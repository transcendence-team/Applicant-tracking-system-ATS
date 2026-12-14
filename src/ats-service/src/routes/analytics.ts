import { Router } from 'express';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { searchDateRange } from '../searchFilters.js';
import { parsePagination, parseQueryPositiveInt, parseRequiredText, requireStaffUser } from '../utils/validation.js';

// Use the same public fields for both staff feeds. Audit details stay admin-only.
const recentActivityQuery = {
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
    select: { id: true, eventType: true, entityType: true, entityId: true, jobId: true, createdAt: true },
};

export const recentActivityRouter = Router();
recentActivityRouter.get('/', verifyToken, async (req, res) => {
    requireStaffUser(req);
    const { page, limit } = parsePagination(req.query);
    const { jobId, eventType, entityType } = req.query;
    const where = {
        jobId: jobId === undefined ? undefined : parseQueryPositiveInt(jobId, 'jobId'),
        eventType: eventType === undefined ? undefined : parseRequiredText(eventType, 'eventType', 100),
        entityType: entityType === undefined ? undefined : parseRequiredText(entityType, 'entityType', 100),
        createdAt: searchDateRange(req.query),
    };
    const [items, total] = await prisma.$transaction([
        prisma.activityEvent.findMany({ ...recentActivityQuery, where, skip: (page - 1) * limit, take: limit }),
        prisma.activityEvent.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});
recentActivityRouter.use(createErrorHandler({ passThroughUnknown: true }));

export const analyticsRouter = Router();

analyticsRouter.get('/', verifyToken, async (req: AuthRequest, res) => {
    requireStaffUser(req);

    const filter = req.query.jobId;
    const jobId = filter === undefined ? undefined : parseQueryPositiveInt(filter, 'jobId');

    const analytics = await prisma.$transaction(async tx => {
        const totalJobs = await tx.job.count({ where: { id: jobId } });
        if (jobId !== undefined && totalJobs === 0) return null;

        const statuses = await tx.applicationStatus.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] });
        const counts = await tx.application.groupBy({
            by: ['jobId', 'statusId'],
            where: { jobId },
            orderBy: { jobId: 'asc' },
            _count: { _all: true },
        });
        const activity = await tx.activityEvent.groupBy({
            by: ['eventType'],
            where: jobId === undefined ? {} : { jobId },
            orderBy: { eventType: 'asc' },
            _count: { _all: true },
        });

        const dailyApplications = await tx.$queryRaw<{ date: string; count: number }[]>`
            SELECT to_char(applied_at, 'YYYY-MM-DD') AS date, count(*)::int AS count
            FROM applications WHERE (${jobId ?? null}::int IS NULL OR job_id = ${jobId ?? null}::int)
            GROUP BY 1 ORDER BY 1`;
        const recommendations = await tx.$queryRaw<{ recommendation: string; count: number }[]>`
            SELECT latest.recommendation, count(*)::int AS count FROM applications a
            JOIN LATERAL (
                SELECT recommendation FROM ai_analyses WHERE application_id = a.id
                ORDER BY created_at DESC, id DESC LIMIT 1
            ) latest ON true
            WHERE latest.recommendation IS NOT NULL
                AND (${jobId ?? null}::int IS NULL OR a.job_id = ${jobId ?? null}::int)
            GROUP BY 1 ORDER BY 1`;
        const recentActivity = await tx.activityEvent.findMany({ ...recentActivityQuery, where: { jobId }, take: 20 });

        const byStatus = new Map<number, number>();
        const byJob = new Map<number, number>();
        if (jobId !== undefined) byJob.set(jobId, 0);
        for (const group of counts) {
            const count = group._count._all;
            byStatus.set(group.statusId, (byStatus.get(group.statusId) ?? 0) + count);
            byJob.set(group.jobId, (byJob.get(group.jobId) ?? 0) + count);
        }
        const pipeline = statuses.map(status => ({ ...status, count: byStatus.get(status.id) ?? 0 }));
        const totalApplications = pipeline.reduce((total, status) => total + status.count, 0);
        const terminalApplications = pipeline.reduce((total, status) => total + (status.isTerminal ? status.count : 0), 0);
        return {
            jobId: jobId ?? null,
            totalJobs,
            totalApplications,
            activeApplications: totalApplications - terminalApplications,
            terminalApplications,
            pipeline, dailyApplications, recommendations, recentActivity,
            applicationsByJob: [...byJob].map(([id, count]) => ({ jobId: id, count })),
            activity: activity.map(event => ({ eventType: event.eventType, count: event._count._all })),
        };
    }, { isolationLevel: 'RepeatableRead' });

    if (!analytics) {
        throw new ApiError(404, 'JOB_NOT_FOUND', 'Job not found.');
    }
    res.json(analytics);
});

analyticsRouter.use(createErrorHandler({
    notFound: { code: 'JOB_NOT_FOUND', message: 'Job not found.' },
    passThroughUnknown: true,
}));

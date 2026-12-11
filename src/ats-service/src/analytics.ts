import { Router } from 'express';
import { ApiError, createErrorHandler } from './middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { isStaffRole } from './websocket/handlers.js';

export const analyticsRouter = Router();

analyticsRouter.get('/', verifyToken, async (req: AuthRequest, res) => {
    if (!isStaffRole(req.user!.role)) {
        throw new ApiError(403, 'FORBIDDEN', 'HR or admin access is required.');
    }

    const filter = req.query.jobId;
    const jobId = typeof filter === 'string' && /^\d+$/.test(filter) ? Number(filter) : undefined;
    if (filter !== undefined && (jobId === undefined || jobId < 1 || jobId > 2_147_483_647)) {
        throw new ApiError(400, 'VALIDATION_FAILED', 'jobId must be a positive integer.');
    }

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
            where: jobId === undefined ? {} : { metadata: { path: ['jobId'], equals: jobId } },
            orderBy: { eventType: 'asc' },
            _count: { _all: true },
        });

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
            pipeline,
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

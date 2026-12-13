import { Prisma } from './generated/prisma/client.js';
import { Router } from 'express';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { isStaffRole } from './websocket/handlers.js';

export const analyticsRouter = Router();

analyticsRouter.get('/', verifyToken, async (req: AuthRequest, res) => {
    if (!isStaffRole(req.user!.role)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'HR or admin access is required.' });
        return;
    }

    const filter = req.query.jobId;
    const jobId = typeof filter === 'string' && /^\d+$/.test(filter) ? Number(filter) : undefined;
    if (filter !== undefined && (jobId === undefined || jobId < 1 || jobId > 2_147_483_647)) {
        res.status(400).json({ error: 'VALIDATION_FAILED', message: 'jobId must be a positive integer.' });
        return;
    }

    const days = Number(req.query.days ?? '30');
    if ((req.query.days !== undefined && typeof req.query.days !== 'string') ||
        !Number.isInteger(days) || days < 1 || days > 90 || String(days) !== (req.query.days ?? '30')) {
        res.status(400).json({ error: 'VALIDATION_FAILED', message: 'days must be an integer from 1 to 90.' });
        return;
    }
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() - days + 1);
    const end = new Date(today);
    end.setUTCDate(end.getUTCDate() + 1);
    const activityWhere: Prisma.ActivityEventWhereInput =
        jobId === undefined ? {} : { metadata: { path: ['jobId'], equals: jobId } };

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
            where: activityWhere,
            orderBy: { eventType: 'asc' },
            _count: { _all: true },
        });

        const recentActivity = await tx.activityEvent.findMany({
            where: activityWhere,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 25,
        });
        const daily = await tx.$queryRaw<{ date: string; count: number }[]>`
            SELECT to_char(applied_at, 'YYYY-MM-DD') AS date, count(*)::int AS count
            FROM applications
            WHERE applied_at >= ${start} AND applied_at < ${end}
            ${jobId === undefined ? Prisma.empty : Prisma.sql`AND job_id = ${jobId}`}
            GROUP BY 1
        `;
        const dailyCounts = new Map(daily.map(row => [row.date, row.count]));
        const applicationsByDay = Array.from({ length: days }, (_, offset) => {
            const day = new Date(start);
            day.setUTCDate(day.getUTCDate() + offset);
            const date = day.toISOString().slice(0, 10);
            return { date, count: dailyCounts.get(date) ?? 0 };
        });
        const scores = await tx.$queryRaw<{ recommendation: string | null; count: number; scored: number; scoreSum: number }[]>`
            SELECT recommendation::text, count(*)::int AS count, count(match_score)::int AS scored,
                   coalesce(sum(match_score), 0)::float8 AS "scoreSum"
            FROM (
                SELECT DISTINCT ON (analysis.application_id) analysis.recommendation, analysis.match_score
                FROM ai_analyses analysis
                JOIN applications app ON app.id = analysis.application_id
                WHERE analysis.analysis_status = 'COMPLETED'
                ${jobId === undefined ? Prisma.empty : Prisma.sql`AND app.job_id = ${jobId}`}
                ORDER BY analysis.application_id, analysis.created_at DESC, analysis.id DESC
            ) latest
            GROUP BY recommendation
            ORDER BY recommendation
        `;
        const scored = scores.reduce((total, row) => total + row.scored, 0);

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
            days,
            applicationsByDay,
            recentActivity,
            evaluation: {
                averageMatchScore: scored ? scores.reduce((total, row) => total + row.scoreSum, 0) / scored : null,
                recommendationCounts: scores.map(({ recommendation, count }) => ({ recommendation, count })),
            },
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
        res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'Job not found.' });
        return;
    }
    res.json(analytics);
});

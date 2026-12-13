import { Router } from 'express';
import { recordActivity } from '../activity.js';
import { ApiError } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { jobNotFound, lockManagedJob } from '../utils/jobHelpers.js';
import { parseQueryPositiveInt, requireStaffUser, UUID_REGEX, validationError } from '../utils/validation.js';
import { emitNotification } from '../websocket/events.js';

function parseRecruiterId(value: unknown): string {
    if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
        validationError('userId must be a UUID.');
    }
    return value.toLowerCase();
}

async function verifyRecruiter(userId: string, authorization: string | undefined) {
    const unavailable = () => new ApiError(502, 'AUTH_SERVICE_UNAVAILABLE', 'Could not verify the recruiter with the auth service.');
    let response: Response;
    try {
        const url = new URL(`/api/auth/users/${userId}`, process.env.AUTH_API_URL ?? 'http://auth-api:8080');
        response = await fetch(url, {
            headers: { Authorization: authorization ?? '' },
            signal: AbortSignal.timeout(5000),
            redirect: 'error',
        });
    } catch {
        throw unavailable();
    }

    if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 404) throw new ApiError(404, 'RECRUITER_NOT_FOUND', 'Recruiter not found.');
        throw unavailable();
    }

    const recruiter: { id?: unknown; role?: unknown; active?: unknown } | null = await response.json().catch(() => {
        throw unavailable();
    });
    if (typeof recruiter?.id !== 'string' || recruiter.id.toLowerCase() !== userId ||
        typeof recruiter.role !== 'string' || typeof recruiter.active !== 'boolean') {
        throw unavailable();
    }
    if (recruiter.role !== 'ROLE_HR' || !recruiter.active) {
        throw new ApiError(422, 'INVALID_RECRUITER', 'The assignee must be an active HR recruiter.');
    }
}

export const jobRecruitersRouter = Router({ mergeParams: true });
jobRecruitersRouter.use(verifyToken);

jobRecruitersRouter.get('/', async (req: AuthRequest, res) => {
    requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const job = await prisma.job.findUnique({
        where: { id: jobId },
        select: { recruiters: { orderBy: [{ assignedAt: 'asc' }, { userId: 'asc' }] } },
    });
    if (!job) jobNotFound();
    res.json(job.recruiters);
});

jobRecruitersRouter.post('/', async (req: AuthRequest, res) => {
    const actor = requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const userId = parseRecruiterId(req.body?.userId);

    const job = await prisma.job.findUnique({ where: { id: jobId }, select: { id: true } });
    if (!job) jobNotFound();
    await verifyRecruiter(userId, req.headers.authorization);

    const { assignment, notification } = await prisma.$transaction(async tx => {
        const job = await lockManagedJob(tx, jobId);
        if (await tx.jobRecruiter.findUnique({ where: { jobId_userId: { jobId, userId } } })) {
            throw new ApiError(409, 'JOB_RECRUITER_EXISTS', 'This recruiter is already assigned to the job.');
        }
        const assignment = await tx.jobRecruiter.create({ data: { jobId, userId, assignedBy: actor.sub } });
        const notification = await tx.notification.create({
            data: { userId, type: 'JOB_ASSIGNED', title: 'Job assigned', message: job.title },
        });
        await recordActivity(tx, {
            userId: actor.sub, action: 'JOB_RECRUITER_ASSIGNED', entityType: 'job', entityId: jobId, jobId,
            newValues: { recruiterId: userId },
        });
        return { assignment, notification };
    });

    emitNotification({ ...notification, createdAt: notification.createdAt.toISOString() });
    res.status(201).json(assignment);
});

jobRecruitersRouter.delete('/:userId', async (req: AuthRequest, res) => {
    const actor = requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const userId = parseRecruiterId(req.params.userId);

    await prisma.$transaction(async tx => {
        await lockManagedJob(tx, jobId);
        const { count } = await tx.jobRecruiter.deleteMany({ where: { jobId, userId } });
        if (count === 0) throw new ApiError(404, 'JOB_RECRUITER_NOT_FOUND', 'Recruiter assignment not found.');
        await recordActivity(tx, {
            userId: actor.sub, action: 'JOB_RECRUITER_REMOVED', entityType: 'job', entityId: jobId, jobId,
            oldValues: { recruiterId: userId },
        });
    });
    res.status(204).end();
});

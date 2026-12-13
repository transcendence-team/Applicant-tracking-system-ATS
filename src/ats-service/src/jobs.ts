import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import { EmploymentType, JobStatus, WorkArrangement } from './generated/prisma/enums.js';
import { Prisma } from './generated/prisma/client.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { publishNotifications, saveNotifications } from './notificationDelivery.js';
import { recordActivity } from './activity.js';
import { jobSearchFilters, keywordFilter, searchDateRange, searchOrder } from './searchFilters.js';
import { emitJobEvent, emitNotification } from './websocket/events.js';

const maxInt = 2_147_483_647;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

class JobError extends Error {
    constructor(readonly status: number, readonly code: string, message: string) {
        super(message);
    }
}

function invalid(message: string): never {
    throw new JobError(400, 'VALIDATION_FAILED', message);
}

function notFound(): never {
    throw new JobError(404, 'JOB_NOT_FOUND', 'Job not found.');
}

function integer(value: unknown, field: string, max = maxInt): number {
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
        invalid(`${field} must be a positive integer up to ${max}.`);
    }
    return Number(value);
}

function text(value: unknown, field: string, max: number): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || value.includes('\0')) {
        invalid(`${field} must contain between 1 and ${max} characters.`);
    }
    return value.trim();
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
    const match = allowed.find(option => option === value);
    if (!match) invalid(`Invalid ${field}.`);
    return match;
}

function salary(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maxInt) {
        invalid(`${field} must be an integer between 0 and ${maxInt}.`);
    }
    return value;
}

function salaryQuery(value: unknown, field: string) {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) invalid(`${field} must be a nonnegative integer.`);
    return salary(Number(value), field);
}

function timestamp(value: unknown, field: string): Date {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        invalid(`${field} must be an ISO 8601 timestamp with a timezone.`);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) invalid(`Invalid ${field}.`);
    return date;
}

type JobFields = Omit<Prisma.JobUncheckedCreateInput,
    'id' | 'createdBy' | 'createdAt' | 'updatedAt' | 'recruiters' | 'skills' | 'applications'>;

function jobFields(body: unknown): Partial<JobFields> {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
        invalid('Provide a JSON object containing job fields.');
    }
    const result: Partial<JobFields> = {};
    for (const [key, value] of Object.entries(body)) {
        switch (key) {
            case 'title': result.title = text(value, key, 250); break;
            case 'description': result.description = value === null ? null : text(value, key, 100_000); break;
            case 'location': result.location = value === null ? null : text(value, key, 250); break;
            case 'employmentType':
                result.employmentType = value === null ? null : enumValue(value, Object.values(EmploymentType), key);
                break;
            case 'workArrangement': result.workArrangement = enumValue(value, Object.values(WorkArrangement), key); break;
            case 'status': result.status = enumValue(value, Object.values(JobStatus), key); break;
            case 'salaryMin':
            case 'salaryMax': result[key] = value === null ? null : salary(value, key); break;
            case 'publishedAt':
            case 'deadline': result[key] = value === null ? null : timestamp(value, key); break;
            default: invalid(`Unknown job field: ${key}.`);
        }
    }
    return result;
}

function checkSalary({ salaryMin, salaryMax }: Pick<JobFields, 'salaryMin' | 'salaryMax'>) {
    if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) {
        invalid('salaryMin must not exceed salaryMax.');
    }
}

function isStaff(user: AuthRequest['user']): user is NonNullable<AuthRequest['user']> {
    return !!user && uuid.test(user.sub) && (user.role === 'ROLE_HR' || user.role === 'ROLE_ADMIN');
}

function staffUser(req: AuthRequest) {
    if (!isStaff(req.user)) throw new JobError(403, 'FORBIDDEN', 'HR or admin access is required.');
    return req.user;
}

function canManage(req: AuthRequest, createdBy: string) {
    const user = staffUser(req);
    if (user.role !== 'ROLE_ADMIN' && user.sub.toLowerCase() !== createdBy) {
        throw new JobError(403, 'FORBIDDEN', 'Only the job creator or an admin can modify this job.');
    }
}

const optionalToken: RequestHandler = (req, res, next) => {
    if (req.headers.authorization === undefined) next();
    else verifyToken(req, res, next);
};

function visibleJobs(req: AuthRequest): Prisma.JobWhereInput {
    return isStaff(req.user) ? {} : { status: JobStatus.OPEN };
}

export const jobsRouter = Router();

jobsRouter.get('/', optionalToken, async (req, res) => {
    const page = integer(req.query.page ?? '1', 'page', 100_000);
    const limit = integer(req.query.limit ?? '20', 'limit', 100);
    const { status, salaryMin, salaryMax } = req.query;
    const q = keywordFilter(req.query.q, invalid);
    const min = salaryMin === undefined ? undefined : salaryQuery(salaryMin, 'salaryMin');
    const max = salaryMax === undefined ? undefined : salaryQuery(salaryMax, 'salaryMax');
    if (min !== undefined && max !== undefined && min > max) invalid('salaryMin must not exceed salaryMax.');
    const { field, order } = searchOrder(req.query, ['createdAt', 'salaryMin', 'salaryMax', 'deadline', 'title'], invalid);
    const orderBy: Prisma.JobOrderByWithRelationInput | Prisma.JobOrderByWithRelationInput[] =
        field ? [{ [field]: order }, { id: order }] : { id: order };
    const where: Prisma.JobWhereInput = {
        ...visibleJobs(req),
        ...jobSearchFilters(req.query, invalid),
        createdAt: searchDateRange(req.query, invalid),
        AND: status === undefined ? undefined : { status: enumValue(status, Object.values(JobStatus), 'status') },
        ...(min === undefined ? {} : { salaryMin: { gte: min } }),
        ...(max === undefined ? {} : { salaryMax: { lte: max } }),
        ...(q ? { OR: [{ title: q }, { description: q }, { location: q }] } : {}),
    };
    const [items, total] = await prisma.$transaction([
        prisma.job.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy }),
        prisma.job.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

jobsRouter.get('/:id', optionalToken, async (req, res) => {
    const id = integer(req.params.id, 'id');
    const job = await prisma.job.findFirst({ where: { id, ...visibleJobs(req) } });
    if (!job) notFound();
    res.json(job);
});

/** Formats a job record into a WebSocket event payload and broadcasts it. */
function broadcastJob(
    event: 'job:created' | 'job:updated' | 'job:deleted',
    job: { id: number; title: string; status: JobStatus; createdBy: string; updatedAt: Date },
): void {
    emitJobEvent(event, {
        jobId: job.id,
        title: job.title,
        status: job.status,
        createdBy: job.createdBy,
        updatedAt: job.updatedAt.toISOString(),
    });
}

jobsRouter.post('/', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const { title, ...fields } = jobFields(req.body);
    if (!title) invalid('title is required.');
    checkSalary(fields);
    if (!fields.workArrangement) invalid('workArrangement is required. Choose HYBRID or ON_SITE.');
    const { job, notifications } = await prisma.$transaction(async tx => {
        const job = await tx.job.create({ data: { title, ...fields, createdBy: user.sub } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_CREATED', entityType: 'job', entityId: job.id, jobId: job.id,
            newValues: { title: job.title, status: job.status, workArrangement: job.workArrangement },
        });
        const notifications = await saveNotifications(tx, [job.createdBy], {
            type: 'JOB_CREATED', title: 'Job created', message: job.title,
        });
        return { job, notifications };
    });
    publishNotifications(notifications);
    broadcastJob('job:created', job);
    res.location(`/api/ats/jobs/${job.id}`).status(201).json(job);
});

jobsRouter.patch('/:id', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const id = integer(req.params.id, 'id');
    const data = jobFields(req.body);
    const { job, notifications } = await prisma.$transaction(async tx => {
        const current = await tx.job.findUnique({ where: { id } });
        if (!current) notFound();
        canManage(req, current.createdBy);
        checkSalary({ ...current, ...data });
        const updated = await tx.job.update({ where: { id }, data });
        const changed = Object.keys(data) as (keyof typeof data)[];
        const values = (job: typeof updated) => Object.fromEntries(changed.map(key => {
            const value = job[key];
            return [key, value instanceof Date ? value.toISOString() : value];
        }));
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_UPDATED', entityType: 'job', entityId: id, jobId: id,
            oldValues: values(current), newValues: values(updated), metadata: { fields: changed },
        });
        const recruiters = await tx.jobRecruiter.findMany({ where: { jobId: id }, select: { userId: true } });
        const notifications = await saveNotifications(tx, [updated.createdBy, user.sub, ...recruiters.map(r => r.userId)], {
            type: 'JOB_UPDATED', title: 'Job updated', message: updated.title,
        });
        return { job: updated, notifications };
    }, { isolationLevel: 'Serializable' });
    publishNotifications(notifications);
    broadcastJob('job:updated', job);
    res.json(job);
});

jobsRouter.delete('/:id', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const id = integer(req.params.id, 'id');
    const { deletedJob, notifications } = await prisma.$transaction(async tx => {
        // Lock the parent before checking its foreign-key references.
        await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${id} FOR UPDATE`;
        const job = await tx.job.findUnique({ where: { id }, include: { recruiters: true } });
        if (!job) notFound();
        canManage(req, job.createdBy);
        if (await tx.application.findFirst({ where: { jobId: id }, select: { id: true } })) {
            throw new JobError(409, 'JOB_HAS_APPLICATIONS', 'Archive jobs with applications instead.');
        }
        await tx.job.delete({ where: { id } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_DELETED', entityType: 'job', entityId: id, jobId: id,
            oldValues: { title: job.title, status: job.status },
        });
        const notifications = await saveNotifications(tx, [job.createdBy, user.sub, ...job.recruiters.map(r => r.userId)], {
            type: 'JOB_DELETED', title: 'Job deleted', message: job.title,
        });
        return { deletedJob: job, notifications };
    }, { isolationLevel: 'ReadCommitted' });
    publishNotifications(notifications);
    broadcastJob('job:deleted', { ...deletedJob, updatedAt: new Date() });
    res.status(204).end();
});

async function managedJob(tx: Prisma.TransactionClient, req: AuthRequest, jobId: number) {
    // Serialize job relationship changes with other writers, including job deletion.
    await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR UPDATE`;
    const job = await tx.job.findUnique({ where: { id: jobId } });
    if (!job) notFound();
    canManage(req, job.createdBy);
    return job;
}

function skillFields(body: Record<string, unknown>) {
    const { isRequired, importance } = body;
    if (isRequired !== undefined && typeof isRequired !== 'boolean') invalid('isRequired must be boolean.');
    if (importance !== undefined && importance !== null &&
        (typeof importance !== 'number' || !Number.isInteger(importance) || importance < 0 || importance > maxInt)) {
        invalid('importance must be null or a non-negative integer.');
    }
    return { isRequired, importance };
}

function skillSnapshot(link: { skillId: number; isRequired: boolean; importance: number | null }) {
    return { skillId: link.skillId, isRequired: link.isRequired, importance: link.importance };
}

export const skillsRouter = Router();
skillsRouter.get('/', verifyToken, async (req, res) => {
    staffUser(req);
    const page = integer(req.query.page ?? '1', 'page', 100_000);
    const limit = integer(req.query.limit ?? '20', 'limit', 100);
    const [items, total] = await prisma.$transaction([
        prisma.skill.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
        prisma.skill.count(),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit });
});

jobsRouter.get('/:id/skills', optionalToken, async (req, res) => {
    const id = integer(req.params.id, 'id');
    const job = await prisma.job.findFirst({
        where: { id, ...visibleJobs(req) },
        select: { skills: { include: { skill: true }, orderBy: { skillId: 'asc' } } },
    });
    if (!job) notFound();
    res.json(job.skills);
});

jobsRouter.post('/:id/skills', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const { skillId } = req.body ?? {};
    if (typeof skillId !== 'number' || !Number.isInteger(skillId) || skillId < 1 || skillId > maxInt) {
        invalid('skillId must be a positive integer.');
    }
    const data = skillFields(req.body);
    const link = await prisma.$transaction(async tx => {
        await managedJob(tx, req, jobId);
        if (!await tx.skill.findUnique({ where: { id: skillId } })) {
            throw new JobError(404, 'SKILL_NOT_FOUND', 'Skill not found.');
        }
        const where = { jobId_skillId: { jobId, skillId } };
        if (await tx.jobSkill.findUnique({ where })) {
            throw new JobError(409, 'JOB_SKILL_EXISTS', 'This skill is already attached to the job.');
        }
        const created = await tx.jobSkill.create({ data: { jobId, skillId, ...data }, include: { skill: true } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_ADDED', entityType: 'job', entityId: jobId, jobId,
            newValues: skillSnapshot(created),
        });
        return created;
    });
    res.status(201).json(link);
});

jobsRouter.patch('/:id/skills/:skillId', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const skillId = integer(req.params.skillId, 'skillId');
    const data = skillFields(req.body ?? {});
    if (data.isRequired === undefined && data.importance === undefined) invalid('Provide isRequired or importance.');
    const link = await prisma.$transaction(async tx => {
        await managedJob(tx, req, jobId);
        const where = { jobId_skillId: { jobId, skillId } };
        const current = await tx.jobSkill.findUnique({ where, include: { skill: true } });
        if (!current) throw new JobError(404, 'JOB_SKILL_NOT_FOUND', 'Job skill not found.');
        if ((data.isRequired === undefined || data.isRequired === current.isRequired) &&
            (data.importance === undefined || data.importance === current.importance)) return current;
        const updated = await tx.jobSkill.update({ where, data, include: { skill: true } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_UPDATED', entityType: 'job', entityId: jobId, jobId,
            oldValues: skillSnapshot(current), newValues: skillSnapshot(updated),
        });
        return updated;
    });
    res.json(link);
});

jobsRouter.delete('/:id/skills/:skillId', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const skillId = integer(req.params.skillId, 'skillId');
    await prisma.$transaction(async tx => {
        await managedJob(tx, req, jobId);
        const where = { jobId_skillId: { jobId, skillId } };
        const current = await tx.jobSkill.findUnique({ where });
        if (!current) throw new JobError(404, 'JOB_SKILL_NOT_FOUND', 'Job skill not found.');
        await tx.jobSkill.delete({ where });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_REMOVED', entityType: 'job', entityId: jobId, jobId,
            oldValues: skillSnapshot(current),
        });
    });
    res.status(204).end();
});

function recruiterId(value: unknown): string {
    if (typeof value !== 'string' || !uuid.test(value)) invalid('userId must be a UUID.');
    return value.toLowerCase();
}

async function verifyRecruiter(userId: string, authorization: string | undefined) {
    const authUnavailable = () => new JobError(502, 'AUTH_SERVICE_UNAVAILABLE', 'Could not verify the recruiter with the auth service.');
    let response: globalThis.Response;
    try {
        const url = new URL(`/api/auth/users/${userId}`, process.env.AUTH_API_URL ?? 'http://auth-api:8080');
        response = await fetch(url, {
            headers: { Authorization: authorization ?? '' },
            signal: AbortSignal.timeout(5000),
            redirect: 'error',
        });
    } catch {
        throw authUnavailable();
    }
    if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404) throw new JobError(404, 'RECRUITER_NOT_FOUND', 'Recruiter not found.');
        throw authUnavailable();
    }
    const recruiter: { id?: string; role?: string; active?: boolean } | null = await response.json().catch(() => {
        throw authUnavailable();
    });
    if (typeof recruiter?.id !== 'string' || recruiter.id.toLowerCase() !== userId || typeof recruiter.active !== 'boolean' || typeof recruiter.role !== 'string') {
        throw authUnavailable();
    }
    if (!recruiter.active || recruiter.role !== 'ROLE_HR') {
        throw new JobError(422, 'INVALID_RECRUITER', 'The assignee must be an active HR recruiter.');
    }
}

jobsRouter.get('/:id/recruiters', verifyToken, async (req, res) => {
    staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const job = await prisma.job.findUnique({
        where: { id: jobId },
        select: { recruiters: { orderBy: [{ assignedAt: 'asc' }, { userId: 'asc' }] } },
    });
    if (!job) notFound();
    res.json(job.recruiters);
});

jobsRouter.post('/:id/recruiters', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const userId = recruiterId(req.body?.userId);
    const current = await prisma.job.findUnique({ where: { id: jobId }, select: { createdBy: true } });
    if (!current) notFound();
    canManage(req, current.createdBy);
    await verifyRecruiter(userId, req.headers.authorization);
    const { assignment, notification } = await prisma.$transaction(async tx => {
        const job = await managedJob(tx, req, jobId);
        const where = { jobId_userId: { jobId, userId } };
        if (await tx.jobRecruiter.findUnique({ where })) {
            throw new JobError(409, 'JOB_RECRUITER_EXISTS', 'This recruiter is already assigned to the job.');
        }
        const assignment = await tx.jobRecruiter.create({ data: { jobId, userId, assignedBy: user.sub } });
        const notification = await tx.notification.create({
            data: { userId, type: 'JOB_ASSIGNED', title: 'Job assigned', message: job.title },
        });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_RECRUITER_ASSIGNED', entityType: 'job', entityId: jobId, jobId,
            newValues: { recruiterId: userId },
        });
        return { assignment, notification };
    });
    emitNotification({ ...notification, createdAt: notification.createdAt.toISOString() });
    res.status(201).json(assignment);
});

jobsRouter.delete('/:id/recruiters/:userId', verifyToken, async (req, res) => {
    const user = staffUser(req);
    const jobId = integer(req.params.id, 'id');
    const userId = recruiterId(req.params.userId);
    await prisma.$transaction(async tx => {
        await managedJob(tx, req, jobId);
        const result = await tx.jobRecruiter.deleteMany({ where: { jobId, userId } });
        if (result.count === 0) throw new JobError(404, 'JOB_RECRUITER_NOT_FOUND', 'Recruiter assignment not found.');
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_RECRUITER_REMOVED', entityType: 'job', entityId: jobId, jobId,
            oldValues: { recruiterId: userId },
        });
    });
    res.status(204).end();
});

const jobErrors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof JobError) {
        res.status(error.status).json({ error: error.code, message: error.message });
        return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
            res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'Job not found.' });
            return;
        }
        if (error.code === 'P2034' || error.code === 'P2003') {
            res.status(409).json({ error: 'JOB_CONFLICT', message: 'The job changed concurrently or has related records.' });
            return;
        }
    }
    next(error);
};

jobsRouter.use(jobErrors);
skillsRouter.use(jobErrors);

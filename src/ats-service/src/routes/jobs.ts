import { Router } from 'express';
import { recordActivity } from '../activity.js';
import type { Prisma } from '../generated/prisma/client.js';
import { EmploymentType, JobStatus, WorkArrangement } from '../generated/prisma/enums.js';
import { ApiError } from '../middleware/errorHandler.js';
import { verifyToken } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { jobSearchFilters, searchDateRange, searchOrder } from '../searchFilters.js';
import { jobErrorHandler, jobNotFound, visibleJobs } from '../utils/jobHelpers.js';
import {
    optionalToken,
    parseEnumValue,
    parseIsoTimestamp,
    parsePagination,
    parseQueryPositiveInt,
    parseRequiredText,
    parseSalary,
    requireStaffUser,
    validationError,
} from '../utils/validation.js';
import { emitJobEvent, publishNotifications } from '../websocket/events.js';
import { jobSkillsRouter } from './skills.js';

type JobFields = Omit<Prisma.JobUncheckedCreateInput,
    'id' | 'createdBy' | 'createdAt' | 'updatedAt' | 'recruiters' | 'skills' | 'applications'>;

function parseJobFields(body: unknown): Partial<JobFields> {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
        validationError('Provide a JSON object containing job fields.');
    }
    const result: Partial<JobFields> = {};
    for (const [key, value] of Object.entries(body)) {
        switch (key) {
            case 'title': result.title = parseRequiredText(value, key, 250); break;
            case 'description': result.description = value === null ? null : parseRequiredText(value, key, 100_000); break;
            case 'location': result.location = value === null ? null : parseRequiredText(value, key, 250); break;
            case 'employmentType':
                result.employmentType = value === null ? null : parseEnumValue(value, Object.values(EmploymentType), key);
                break;
            case 'workArrangement':
                result.workArrangement = value === null ? null : parseEnumValue(value, Object.values(WorkArrangement), key);
                break;
            case 'status': result.status = parseEnumValue(value, Object.values(JobStatus), key); break;
            case 'salaryMin':
            case 'salaryMax': result[key] = value === null ? null : parseSalary(value, key); break;
            case 'publishedAt':
            case 'deadline': result[key] = value === null ? null : parseIsoTimestamp(value, key); break;
            default: validationError(`Unknown job field: ${key}.`);
        }
    }
    return result;
}

function checkSalaryRange({ salaryMin, salaryMax }: Pick<JobFields, 'salaryMin' | 'salaryMax'>) {
    if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) {
        validationError('salaryMin must not exceed salaryMax.');
    }
}

/** Formats a job record into a WebSocket event payload and broadcasts it. */
function broadcastJob(
    event: 'job:created' | 'job:updated' | 'job:deleted',
    job: { id: number; title: string; status: JobStatus; createdBy: string; updatedAt: Date },
    wasOpen = false,
): void {
    emitJobEvent(event, {
        jobId: job.id,
        title: job.title,
        status: job.status,
        createdBy: job.createdBy,
        updatedAt: job.updatedAt.toISOString(),
    }, wasOpen);
}

const nullableJobSortFields = new Set(['salaryMin', 'salaryMax', 'deadline'] as const);

export const jobsRouter = Router();

jobsRouter.get('/', optionalToken, async (req, res) => {
    const { page, limit } = parsePagination(req.query);
    const { status } = req.query;
    const filters = jobSearchFilters(req.query);
    const andConditions: Prisma.JobWhereInput[] = [];
    if (filters.AND) {
        andConditions.push(...(Array.isArray(filters.AND) ? filters.AND : [filters.AND]));
        delete filters.AND;
    }
    if (status !== undefined) {
        andConditions.push({ status: parseEnumValue(status, Object.values(JobStatus), 'status') });
    }
    const where: Prisma.JobWhereInput = {
        ...visibleJobs(req),
        ...filters,
        createdAt: searchDateRange(req.query),
        AND: andConditions.length === 0 ? undefined : andConditions.length === 1 ? andConditions[0] : andConditions,
    };
    const orderBy = searchOrder(
        req.query,
        ['createdAt', 'salaryMin', 'salaryMax', 'deadline', 'title'] as const,
        nullableJobSortFields,
    );
    const [items, total] = await prisma.$transaction([
        prisma.job.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy }),
        prisma.job.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

jobsRouter.get('/:id', optionalToken, async (req, res) => {
    const id = parseQueryPositiveInt(req.params.id, 'id');
    const job = await prisma.job.findFirst({ where: { id, ...visibleJobs(req) } });
    if (!job) jobNotFound();
    res.json(job);
});

jobsRouter.post('/', verifyToken, async (req, res) => {
    const user = requireStaffUser(req);
    const { title, ...fields } = parseJobFields(req.body);
    if (!title) validationError('title is required.');
    checkSalaryRange(fields);
    if (!fields.workArrangement) validationError('workArrangement is required. Choose HYBRID, ON_SITE, or REMOTE.');
    const { job, notification } = await prisma.$transaction(async tx => {
        const created = await tx.job.create({ data: { title, ...fields, createdBy: user.sub } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_CREATED', entityType: 'job', entityId: created.id, jobId: created.id,
            newValues: { title: created.title, status: created.status, workArrangement: created.workArrangement },
        });
        const notification = await tx.notification.create({
            data: { userId: created.createdBy, type: 'JOB_CREATED', title: 'Job created', message: created.title },
        });
        return { job: created, notification };
    });
    publishNotifications([notification]);
    broadcastJob('job:created', job);
    res.location(`/api/ats/jobs/${job.id}`).status(201).json(job);
});

jobsRouter.patch('/:id', verifyToken, async (req, res) => {
    const user = requireStaffUser(req);
    const id = parseQueryPositiveInt(req.params.id, 'id');
    const data = parseJobFields(req.body);
    const { job, notification, wasOpen } = await prisma.$transaction(async tx => {
        const current = await tx.job.findUnique({ where: { id } });
        if (!current) jobNotFound();
        checkSalaryRange({ ...current, ...data });
        const updated = await tx.job.update({ where: { id }, data });
        const changed = Object.keys(data) as (keyof typeof data)[];
        const values = (record: typeof updated) => Object.fromEntries(changed.map(key => {
            const value = record[key];
            return [key, value instanceof Date ? value.toISOString() : value];
        }));
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_UPDATED', entityType: 'job', entityId: id, jobId: id,
            oldValues: values(current), newValues: values(updated), metadata: { fields: changed },
        });
        const notification = await tx.notification.create({
            data: { userId: updated.createdBy, type: 'JOB_UPDATED', title: 'Job updated', message: updated.title },
        });
        return { job: updated, notification, wasOpen: current.status === JobStatus.OPEN };
    }, { isolationLevel: 'Serializable' });
    publishNotifications([notification]);
    broadcastJob('job:updated', job, wasOpen);
    res.json(job);
});

jobsRouter.delete('/:id', verifyToken, async (req, res) => {
    const user = requireStaffUser(req);
    const id = parseQueryPositiveInt(req.params.id, 'id');
    const { deletedJob, notification } = await prisma.$transaction(async tx => {
        // Lock the parent before checking its foreign-key references.
        await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${id} FOR UPDATE`;
        const job = await tx.job.findUnique({ where: { id } });
        if (!job) jobNotFound();
        if (await tx.application.findFirst({ where: { jobId: id }, select: { id: true } })) {
            throw new ApiError(409, 'JOB_HAS_APPLICATIONS', 'Archive jobs with applications instead.');
        }
        await tx.job.delete({ where: { id } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_DELETED', entityType: 'job', entityId: id, jobId: id,
            oldValues: { title: job.title, status: job.status },
        });
        const notification = await tx.notification.create({
            data: { userId: job.createdBy, type: 'JOB_DELETED', title: 'Job deleted', message: job.title },
        });
        return { deletedJob: job, notification };
    }, { isolationLevel: 'ReadCommitted' });
    publishNotifications([notification]);
    broadcastJob('job:deleted', { ...deletedJob, updatedAt: new Date() });
    res.status(204).end();
});

jobsRouter.use('/:id/skills', jobSkillsRouter);
jobsRouter.use(jobErrorHandler);

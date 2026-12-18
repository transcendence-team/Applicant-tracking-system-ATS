import { Recommendation } from '../generated/prisma/enums.js';
import { aiRateLimit } from './ai.js';
import { Router, type Response } from 'express';
import { recordActivity } from '../activity.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { analyzeApplication } from '../resumeAnalysis.js';
import { jobSearchFilters, searchDateRange, searchOrder } from '../searchFilters.js';
import {
    isPositiveInt,
    parsePagination,
    parseEnumValue,
    parsePositiveInt,
    requireApplicant,
    validationError,
} from '../utils/validation.js';
import { emitApplicationEvent, emitApplicationMoved, publishNotifications } from '../websocket/events.js';
import { isStaffRole } from '../websocket/handlers.js';

const applicationRelations = {
    status: true,
    job: { select: { id: true, title: true, location: true, employmentType: true, workArrangement: true, status: true } },
    resume: { select: { id: true, originalFilename: true, uploadedAt: true } },
} satisfies Prisma.ApplicationInclude;

type ApplicationWithStatus = Prisma.ApplicationGetPayload<{ include: { status: true } }>;

function applicationEvent(application: ApplicationWithStatus) {
    return {
        applicationId: application.id,
        jobId: application.jobId,
        userId: application.userId,
        statusId: application.statusId,
        statusName: application.status.name,
        version: application.version,
        timestamp: application.updatedAt.toISOString(),
    };
}

function jobRecipients(job: { createdBy: string; recruiters: { userId: string }[] }) {
    return [...new Set([job.createdBy, ...job.recruiters.map(recruiter => recruiter.userId)])];
}

function visibleApplications(user: NonNullable<AuthRequest['user']>): Prisma.ApplicationWhereInput {
    return isStaffRole(user.role) ? {} : { userId: user.sub };
}

function applicationNotFound(): never {
    throw new ApiError(404, 'APPLICATION_NOT_FOUND', 'Application not found.');
}

function versionConflict(): never {
    throw new ApiError(409, 'VERSION_CONFLICT', 'The application has changed. Reload it and try again.');
}

const staffAiAnalysisInclude = {
    aiAnalyses: {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: {
            id: true,
            applicationId: true,
            analysisStatus: true,
            matchScore: true,
            recommendation: true,
            summary: true,
            completedAt: true,
            skillMatches: {
                select: {
                    id: true,
                    skillId: true,
                    matchType: true,
                    skill: { select: { id: true, name: true } },
                },
            },
        },
    },
} satisfies Prisma.ApplicationInclude;

const applicantHistoryInclude = {
    history: {
        orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
        select: {
            toStatus: { select: { name: true } },
        },
    },
} satisfies Prisma.ApplicationInclude;

function applicationInclude(staff: boolean): Prisma.ApplicationInclude {
    return staff ? { ...applicationRelations, ...staffAiAnalysisInclude } : applicationRelations;
}

async function changeStatus(
    id: number,
    user: NonNullable<AuthRequest['user']>,
    change: { kind: 'withdraw'; version?: number } | { kind: 'move'; statusId: number; version: number; comment?: string },
) {
    return prisma.$transaction(async tx => {
        const current = await tx.application.findFirst({
            where: { id, ...visibleApplications(user) },
            include: { status: true, job: { include: { recruiters: true } } },
        });
        if (!current) applicationNotFound();
        const version = change.version ?? current.version;
        if (version !== current.version) versionConflict();

        const withdrawing = change.kind === 'withdraw';
        const destination = await tx.applicationStatus.findUnique({
            where: withdrawing ? { name: 'Withdrawn' } : { id: change.statusId },
        });
        if (!destination) {
            if (withdrawing) throw new ApiError(503, 'STATUS_NOT_CONFIGURED', 'The Withdrawn status is missing.');
            throw new ApiError(404, 'STATUS_NOT_FOUND', 'Kanban status not found.');
        }
        if (withdrawing ? current.status.isTerminal : current.status.name === 'Withdrawn' || destination.name === 'Withdrawn') {
            throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'This status transition is unavailable.');
        }
        if (current.statusId === destination.id) {
            throw new ApiError(409, 'STATUS_UNCHANGED', 'The application is already in this column.');
        }

        // Recheck the version in the write itself. A concurrent commit can invalidate the earlier read.
        const result = await tx.application.updateMany({
            where: { id, version },
            data: { statusId: destination.id, version: { increment: 1 } },
        });
        if (result.count !== 1) versionConflict();
        const application = await tx.application.findUniqueOrThrow({ where: { id }, include: { status: true } });
        await tx.applicationStatusHistory.create({
            data: {
                applicationId: id, fromStatusId: current.statusId, toStatusId: destination.id,
                changedBy: user.sub, changedAt: application.updatedAt,
                comment: change.kind === 'move' ? change.comment : undefined,
            },
        });
        const recipients = withdrawing
            ? [...new Set([current.userId, ...jobRecipients(current.job)])]
            : [current.userId];
        const statusLabel = destination.name === 'Screening' ? 'Reviewing' : destination.name;
        const notifications = await tx.notification.createManyAndReturn({
            data: recipients.map(userId => ({
                userId, applicationId: id, type: withdrawing ? 'APPLICATION_WITHDRAWN' : 'STATUS_CHANGED',
                title: withdrawing ? 'Application withdrawn' : 'Application status changed',
                message: `${current.job.title}: ${statusLabel}`,
            })),
        });
        await recordActivity(tx, {
            userId: user.sub, action: withdrawing ? 'APPLICATION_WITHDRAWN' : 'APPLICATION_MOVED',
            entityType: 'application', entityId: id, jobId: current.jobId,
            oldValues: { statusId: current.statusId, version: current.version },
            newValues: { statusId: application.statusId, version: application.version },
        });
        return { application, previousStatusId: current.statusId, notifications };
    });
}

export const applicationsRouter = Router();
applicationsRouter.use(verifyToken);

applicationsRouter.get('/', async (req: AuthRequest, res) => {
    const { page, limit } = parsePagination(req.query);
    const staff = isStaffRole(req.user!.role);
    const { status } = req.query;
    if (status !== undefined && (typeof status !== 'string' || !status.trim() || status.length > 250 || status.includes('\0'))) {
        validationError('status must be an application status name.');
    }
    const excludeStatus = req.query.excludeStatus;
    if (excludeStatus !== undefined && (typeof excludeStatus !== 'string' || !excludeStatus.trim() || excludeStatus.length > 250 || excludeStatus.includes('\0'))) {
        validationError('excludeStatus must be an application status name.');
    }
    const job = jobSearchFilters(req.query);
    const jobId = req.query.jobId === undefined ? undefined : parsePositiveInt(req.query.jobId, 'jobId');
    const statusId = req.query.statusId === undefined ? undefined : parsePositiveInt(req.query.statusId, 'statusId');
    let recommendation: Recommendation | undefined;
    let notAnalyzed = false;
    if (req.query.recommendation !== undefined) {
        if (!staff) throw new ApiError(403, 'FORBIDDEN', 'Staff access required.');
        if (req.query.recommendation === 'NOT_ANALYZED') {
            notAnalyzed = true;
        } else {
            recommendation = parseEnumValue(req.query.recommendation, Object.values(Recommendation), 'recommendation');
        }
    }
    const orderBy = searchOrder(req.query, ['appliedAt', 'updatedAt'] as const);
    const where: Prisma.ApplicationWhereInput = {
        ...visibleApplications(req.user!),
        job: Object.keys(job).length ? { is: job } : undefined,
        appliedAt: searchDateRange(req.query),
        status: typeof status === 'string' ? { is: { name: { equals: status.trim(), mode: 'insensitive' } } } : undefined,
        ...(typeof excludeStatus === 'string' ? {
            NOT: { status: { is: { name: { equals: excludeStatus.trim(), mode: 'insensitive' } } } },
        } : {}),
        ...(jobId === undefined ? {} : { jobId }),
        ...(statusId === undefined ? {} : { statusId }),
        ...(notAnalyzed ? { aiAnalyses: { none: { recommendation: { not: null } } } } : {}),
    };
    const [items, total] = await prisma.$transaction(async tx => {
        if (recommendation !== undefined) {
            // Match only the assessment displayed by the staff list, inside the same RepeatableRead snapshot.
            const matches = await tx.$queryRaw<{ application_id: number }[]>`
                SELECT a.id AS application_id
                FROM applications a
                JOIN LATERAL (
                    SELECT recommendation FROM ai_analyses
                    WHERE application_id = a.id
                    ORDER BY created_at DESC, id DESC
                    LIMIT 1
                ) latest ON true
                WHERE latest.recommendation::text = ${recommendation}
                  AND (${jobId ?? null}::int IS NULL OR a.job_id = ${jobId ?? null}::int)
                  AND (${statusId ?? null}::int IS NULL OR a.status_id = ${statusId ?? null}::int)`;
            where.id = { in: matches.map(row => row.application_id) };
        }
        const found = await tx.application.findMany({
            where,
            include: staff ? applicationInclude(true) : { ...applicationInclude(false), ...applicantHistoryInclude },
            orderBy,
            skip: (page - 1) * limit,
            take: limit,
        });
        const count = await tx.application.count({ where });
        return [found, count] as const;
    }, { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

applicationsRouter.get('/:id', async (req: AuthRequest, res) => {
    const id = parsePositiveInt(req.params.id, 'id');
    const staff = isStaffRole(req.user!.role);
    const application = await prisma.application.findFirst({
        where: { id, ...visibleApplications(req.user!) },
        include: {
            ...applicationInclude(staff),
            history: {
                orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
                select: {
                    id: true, fromStatusId: true, toStatusId: true, changedAt: true,
                    changedBy: staff, comment: staff,
                },
            },
        },
    });
    if (!application) applicationNotFound();
    res.json(application);
});

applicationsRouter.post('/', requireApplicant, async (req: AuthRequest, res) => {
    const { jobId, resumeId, coverLetter } = req.body ?? {};
    if (!isPositiveInt(jobId) || !isPositiveInt(resumeId) ||
        (coverLetter !== undefined && (typeof coverLetter !== 'string' || coverLetter.length > 10_000 || coverLetter.includes('\0')))) {
        validationError('Provide a job ID, resume ID, and an optional cover letter up to 10000 characters.');
    }
    const userId = req.user!.sub;
    const { application, notifications } = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR SHARE`;
        const job = await tx.job.findUnique({
            where: { id: jobId, status: 'OPEN' },
            include: { recruiters: true },
        });
        if (!job) throw new ApiError(404, 'JOB_NOT_FOUND', 'Open job not found.');
        if (job.deadline && job.deadline <= new Date()) {
            throw new ApiError(409, 'JOB_DEADLINE_PASSED', 'The application deadline has passed.');
        }
        await tx.$queryRaw`SELECT id FROM resumes WHERE id = ${resumeId} FOR SHARE`;
        const resume = await tx.resume.findFirst({ where: { id: resumeId, userId, deletedAt: null } });
        if (!resume) throw new ApiError(404, 'RESUME_NOT_FOUND', 'Your resume was not found.');
        const initialStatus = { name: 'Applied' };
        let status = await tx.applicationStatus.findUnique({ where: initialStatus });
        if (!status) {
            await tx.applicationStatus.createMany({ data: { ...initialStatus, position: 1 }, skipDuplicates: true });
            status = await tx.applicationStatus.findUniqueOrThrow({ where: initialStatus });
        }
        const application = await tx.application.create({
            data: {
                jobId, resumeId, userId, coverLetter, statusId: status.id,
                history: { create: { toStatusId: status.id, changedBy: userId } },
            },
            include: { status: true },
        });
        const notifications = await tx.notification.createManyAndReturn({
            data: [
                { userId, applicationId: application.id, type: 'APPLICATION_RECEIVED', title: 'Application received', message: job.title },
                ...jobRecipients(job).map(recipient => ({
                    userId: recipient, applicationId: application.id, type: 'NEW_APPLICANT' as const,
                    title: 'New applicant', message: job.title,
                })),
            ],
        });
        await recordActivity(tx, {
            userId, action: 'APPLICATION_CREATED', entityType: 'application', entityId: application.id, jobId,
            newValues: { statusId: application.statusId, version: application.version },
        });
        return { application, notifications };
    });

    res.status(201).json(application);
    emitApplicationEvent('application:created', applicationEvent(application));
    publishNotifications(notifications);
});

applicationsRouter.post('/:id/withdraw', requireApplicant, async (req: AuthRequest, res) => {
    const id = parsePositiveInt(req.params.id, 'id');
    const version: unknown = req.body?.version;
    if (version !== undefined && !isPositiveInt(version)) {
        validationError('version must be a positive integer.');
    }
    const { application, notifications } = await changeStatus(id, req.user!, { kind: 'withdraw', version });
    res.json(application);
    emitApplicationEvent('application:withdrawn', applicationEvent(application));
    publishNotifications(notifications);
});

applicationsRouter.patch('/:id/status', async (req: AuthRequest, res) => {
    const user = req.user!;
    if (!isStaffRole(user.role)) throw new ApiError(403, 'FORBIDDEN', 'HR or admin access is required.');
    const id = parsePositiveInt(req.params.id, 'id');
    const { statusId, version, comment } = req.body ?? {};
    if (!isPositiveInt(statusId) || !isPositiveInt(version) ||
        (comment !== undefined && (typeof comment !== 'string' || comment.length > 10_000 || comment.includes('\0')))) {
        validationError('Provide a status ID, version, and an optional comment up to 10000 characters.');
    }
    const { application, previousStatusId, notifications } = await changeStatus(id, user, { kind: 'move', statusId, version, comment });
    res.json(application);
    emitApplicationMoved({
        applicationId: id,
        jobId: application.jobId,
        userId: application.userId,
        fromStatusId: previousStatusId,
        toStatusId: application.statusId,
        toStatusName: application.status.name,
        version: application.version,
        changedBy: user.sub,
        changedAt: application.updatedAt.toISOString(),
    });
    publishNotifications(notifications);
});

const analysisRateLimit = aiRateLimit();

async function handleAnalysisRequest(req: AuthRequest, res: Response, force: boolean) {
    const user = req.user!;
    if (!isStaffRole(user.role)) throw new ApiError(403, 'FORBIDDEN', 'HR or admin access is required.');
    const id = parsePositiveInt(req.params.id, 'id');
    const { analysis, job, resume } = await prisma.$transaction(async tx => {
        // Lock the application row so concurrent HR clicks cannot queue duplicate LLM calls.
        await tx.$queryRaw`SELECT id FROM applications WHERE id = ${id} FOR UPDATE`;
        const application = await tx.application.findUnique({
            where: { id },
            include: {
                job: { include: { skills: { include: { skill: true } }, recruiters: true } },
                resume: true,
                aiAnalyses: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
            },
        });
        if (!application) applicationNotFound();
        const latest = application.aiAnalyses[0];
        if (latest && (latest.analysisStatus === 'PENDING' || latest.analysisStatus === 'PROCESSING')) {
            throw new ApiError(409, 'ANALYSIS_IN_PROGRESS', 'AI analysis is already running for this application.');
        }
        if (!force && latest?.analysisStatus === 'COMPLETED') {
            throw new ApiError(409, 'ALREADY_ANALYZED', 'This application has already been analyzed by AI.');
        }
        if (!application.resume || application.resume.deletedAt) {
            throw new ApiError(400, 'RESUME_MISSING', 'Application has no resume to analyze.');
        }
        const analysis = await tx.aiAnalysis.create({
            data: { applicationId: application.id, resumeId: application.resume.id, analysisStatus: 'PENDING' },
        });
        return { analysis, job: application.job, resume: application.resume };
    });
    res.status(202).json(analysis);
    void analyzeApplication(analysis.id, id, job, resume, user.sub).catch(error => {
        console.error('Could not record AI analysis outcome:', analysis.id, error instanceof Error ? error.name : 'UnknownError');
    });
}

applicationsRouter.post('/:id/analyze', analysisRateLimit, async (req: AuthRequest, res) => {
    await handleAnalysisRequest(req, res, false);
});

applicationsRouter.post('/:id/reanalyze', analysisRateLimit, async (req: AuthRequest, res) => {
    await handleAnalysisRequest(req, res, true);
});

applicationsRouter.use(createErrorHandler({
    uniqueConflict: { code: 'ALREADY_APPLIED', message: 'You have already applied for this job.' },
    notFound: { code: 'APPLICATION_NOT_FOUND', message: 'Application not found.' },
    passThroughUnknown: true,
}));

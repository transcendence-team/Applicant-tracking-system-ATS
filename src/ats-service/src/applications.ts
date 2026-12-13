import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, open, unlink } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import multer from 'multer';
import { Prisma, Recommendation } from './generated/prisma/client.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { analyzeApplication } from './resumeAnalysis.js';
import { publishNotifications, saveNotifications } from './notificationDelivery.js';
import { recordActivity } from './activity.js';
import { jobSearchFilters, keywordFilter, searchDateRange, searchOrder } from './searchFilters.js';
import { emitApplicationEvent, emitApplicationMoved } from './websocket/events.js';
import { isStaffRole } from './websocket/handlers.js';

class SubmissionError extends Error {
    constructor(readonly status: number, readonly code: string, message: string) {
        super(message);
    }
}

const applicantOnly: RequestHandler = (req: AuthRequest, res, next) => {
    if (req.user?.role !== 'ROLE_APPLICANT') {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Applicant access is required.' });
        return;
    }
    next();
};

const maxPdfSize = 10 * 1024 * 1024;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxPdfSize, files: 1, fields: 0, parts: 1 },
    fileFilter(_req, file, callback) {
        if (file.mimetype !== 'application/pdf' || !/\.pdf$/i.test(file.originalname)) {
            callback(new SubmissionError(415, 'PDF_REQUIRED', 'Upload a PDF using the file field.'));
            return;
        }
        callback(null, true);
    },
});

const submissionErrors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof SubmissionError) {
        res.status(error.status).json({ error: error.code, message: error.message });
        return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        res.status(409).json({ error: 'ALREADY_APPLIED', message: 'You have already applied for this job.' });
        return;
    }
    next(error);
};

export const resumesRouter = Router();
resumesRouter.use(verifyToken);
resumesRouter.post('/', applicantOnly, (req, res, next) => {
    upload.single('file')(req, res, error => {
        if (error instanceof SubmissionError) return next(error);
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            return next(new SubmissionError(413, 'PDF_TOO_LARGE', 'PDFs must be at most 10 MiB.'));
        }
        if (error) return next(new SubmissionError(400, 'INVALID_UPLOAD', 'Send one PDF in the file field.'));
        next();
    });
}, async (req: AuthRequest, res) => {
    const file = req.file;
    if (!file || !/^%PDF-\d\.\d[\r\n]/.test(file.buffer.subarray(0, 10).toString('latin1')) ||
        !/%%EOF\s*$/.test(file.buffer.subarray(-1024).toString('latin1'))) {
        throw new SubmissionError(400, 'INVALID_PDF', 'A PDF with a valid header and end marker is required.');
    }

    const directory = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads');
    const storagePath = `${randomUUID()}.pdf`;
    const filePath = join(directory, storagePath);
    await mkdir(directory, { recursive: true });
    const handle = await open(filePath, 'wx', 0o600);
    let result;
    try {
        try {
            await handle.writeFile(file.buffer);
        } finally {
            await handle.close();
        }
        result = await prisma.$transaction(async tx => {
            const resume = await tx.resume.create({
                data: {
                    userId: req.user!.sub,
                    originalFilename: file.originalname,
                    storagePath,
                    mimeType: file.mimetype,
                    fileSize: file.size,
                    fileHash: createHash('sha256').update(file.buffer).digest('hex'),
                    extraction: { create: {} },
                },
                select: { id: true, userId: true, originalFilename: true, uploadedAt: true },
            });
            await recordActivity(tx, { userId: resume.userId, action: 'RESUME_UPLOADED', entityType: 'resume', entityId: resume.id });
            const notifications = await saveNotifications(tx, [resume.userId], {
                type: 'RESUME_UPLOADED', title: 'Resume uploaded', message: resume.originalFilename,
            });
            return { resume, notifications };
        });
    } catch (error) {
        await unlink(filePath).catch(cleanupError => console.error('Resume cleanup failed:', cleanupError.code));
        throw error;
    }
    publishNotifications(result.notifications);
    res.status(201).json({ resume: result.resume });
});

resumesRouter.get('/', applicantOnly, async (req: AuthRequest, res) => {
    const items = await prisma.resume.findMany({
        where: { userId: req.user!.sub, deletedAt: null },
        orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, userId: true, originalFilename: true, uploadedAt: true, fileSize: true },
    });
    res.json({ items });
});

resumesRouter.get('/:id/download', async (req: AuthRequest, res) => {
    const user = req.user!;
    const id = positiveInt(req.params.id, 'id');
    const resume = await prisma.resume.findFirst({
        where: { id, deletedAt: null, ...(isStaffRole(user.role) ? {} : { userId: user.sub }) },
        select: { id: true, originalFilename: true, storagePath: true, mimeType: true },
    });
    if (!resume) throw new SubmissionError(404, 'RESUME_NOT_FOUND', 'Resume not found.');

    const uploadRoot = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads');
    const filePath = resolve(uploadRoot, resume.storagePath);
    if (!filePath.startsWith(uploadRoot + '/')) {
        throw new SubmissionError(404, 'RESUME_NOT_FOUND', 'Resume file not found.');
    }
    try {
        await access(filePath);
    } catch {
        throw new SubmissionError(404, 'RESUME_FILE_MISSING', 'Resume file is not available on disk.');
    }

    const safeName = basename(resume.originalFilename).replace(/["\r\n]/g, '_');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', resume.mimeType || 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.sendFile(filePath);
});

resumesRouter.delete('/:id', async (req: AuthRequest, res) => {
    const user = req.user!;
    const id = positiveInt(req.params.id, 'id');
    const { filePath, notifications } = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM resumes WHERE id = ${id} FOR UPDATE`;
        const resume = await tx.resume.findFirst({
            where: { id, ...(user.role === 'ROLE_ADMIN' ? {} : { userId: user.sub }) },
        });
        if (!resume) throw new SubmissionError(404, 'RESUME_NOT_FOUND', 'Resume not found.');
        const root = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads');
        const filePath = resolve(root, resume.storagePath);
        if (!filePath.startsWith(root + '/')) {
            throw new SubmissionError(404, 'RESUME_NOT_FOUND', 'Resume file not found.');
        }
        if (resume.deletedAt) return { filePath, notifications: [] };
        const pending = await tx.aiAnalysis.findFirst({
            where: {
                application: { resumeId: id },
                analysisStatus: { in: ['PENDING', 'PROCESSING'] },
            },
            select: { id: true },
        });
        if (pending) throw new SubmissionError(409, 'RESUME_IN_USE', 'Resume processing is in progress. Try again when it finishes.');
        await tx.resume.update({ where: { id }, data: { deletedAt: new Date() } });
        await recordActivity(tx, { userId: user.sub, action: 'RESUME_DELETED', entityType: 'resume', entityId: id });
        const notifications = await saveNotifications(tx, [resume.userId], {
            type: 'RESUME_DELETED', title: 'Resume deleted', message: resume.originalFilename,
        });
        return { filePath, notifications };
    });
    publishNotifications(notifications);
    try {
        await unlink(filePath);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw new SubmissionError(503, 'RESUME_CLEANUP_FAILED', 'The resume is hidden. Retry deletion to remove the file.');
        }
    }
    res.status(204).end();
});

resumesRouter.use(submissionErrors);

function isId(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

function positiveInt(value: unknown, field: string, max = 2_147_483_647): number {
    const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (!isId(number) || number > max) {
        throw new SubmissionError(400, 'VALIDATION_FAILED', `${field} must be a positive integer up to ${max}.`);
    }
    return number;
}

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
    throw new SubmissionError(404, 'APPLICATION_NOT_FOUND', 'Application not found.');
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

function applicationInclude(staff: boolean): Prisma.ApplicationInclude {
    return staff ? { ...applicationRelations, ...staffAiAnalysisInclude } : applicationRelations;
}

export const applicationsRouter = Router();
applicationsRouter.use(verifyToken);

applicationsRouter.get('/', async (req: AuthRequest, res) => {
    const page = positiveInt(req.query.page ?? '1', 'page', 100_000);
    const limit = positiveInt(req.query.limit ?? '20', 'limit', 100);
    const staff = isStaffRole(req.user!.role);
    const invalid = (message: string): never => {
        throw new SubmissionError(400, 'VALIDATION_FAILED', message);
    };
    const { status } = req.query;
    if (status !== undefined && (typeof status !== 'string' || !status.trim() || status.length > 250 || status.includes('\0'))) {
        invalid('status must be an application status name.');
    }
    const job = jobSearchFilters(req.query, invalid);
    const q = keywordFilter(req.query.q, invalid);
    const { field, order } = searchOrder(req.query, ['appliedAt', 'updatedAt'], invalid);
    const orderBy: Prisma.ApplicationOrderByWithRelationInput | Prisma.ApplicationOrderByWithRelationInput[] =
        field ? [{ [field]: order }, { id: order }] : { id: order };
    const { recommendation } = req.query;
    if (recommendation !== undefined && !staff) {
        throw new SubmissionError(403, 'FORBIDDEN', 'HR or admin access is required to filter recommendations.');
    }
    const match = Object.values(Recommendation).find(option => option === recommendation);
    if (recommendation !== undefined && !match) invalid('Invalid recommendation.');
    const where: Prisma.ApplicationWhereInput = {
        ...visibleApplications(req.user!),
        ...(q ? { OR: [{ coverLetter: q }, { job: { is: { title: q } } }] } : {}),
        job: Object.keys(job).length ? { is: job } : undefined,
        appliedAt: searchDateRange(req.query, invalid),
        status: typeof status === 'string' ? { is: { name: { equals: status.trim(), mode: 'insensitive' } } } : undefined,
        ...(req.query.jobId === undefined ? {} : { jobId: positiveInt(req.query.jobId, 'jobId') }),
        ...(req.query.statusId === undefined ? {} : { statusId: positiveInt(req.query.statusId, 'statusId') }),
    };
    const find = (db: Prisma.TransactionClient) => db.application.findMany({
        where, include: applicationInclude(staff), orderBy, skip: (page - 1) * limit, take: limit,
    });
    const options = { isolationLevel: 'RepeatableRead' } as const;
    const [items, total] = match
        ? await prisma.$transaction(async tx => {
            const rows = await tx.$queryRaw<{ id: number }[]>`
                SELECT latest.application_id AS id
                FROM (
                    SELECT DISTINCT ON (application_id) application_id, recommendation
                    FROM ai_analyses
                    ORDER BY application_id, created_at DESC, id DESC
                ) latest
                WHERE latest.recommendation = ${match}::"Recommendation"
            `;
            where.id = { in: rows.map(row => row.id) };
            const items = await find(tx);
            return [items, await tx.application.count({ where })] as const;
        }, options)
        : await prisma.$transaction([find(prisma), prisma.application.count({ where })], options);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

applicationsRouter.get('/:id', async (req: AuthRequest, res) => {
    const id = positiveInt(req.params.id, 'id');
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

applicationsRouter.post('/', applicantOnly, async (req: AuthRequest, res) => {
    const { jobId, resumeId, coverLetter } = req.body ?? {};
    if (!isId(jobId) || !isId(resumeId) ||
        (coverLetter !== undefined && (typeof coverLetter !== 'string' || coverLetter.length > 10_000 || coverLetter.includes('\0')))) {
        throw new SubmissionError(400, 'VALIDATION_FAILED', 'Provide a job ID, resume ID, and an optional cover letter up to 10000 characters.');
    }
    const userId = req.user!.sub;
    const { application, analysis, job, resume, notifications } = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR SHARE`;
        const job = await tx.job.findUnique({
            where: { id: jobId, status: 'OPEN' },
            include: { skills: { where: { isRequired: true }, include: { skill: true } }, recruiters: true },
        });
        if (!job) throw new SubmissionError(404, 'JOB_NOT_FOUND', 'Open job not found.');
        if (job.deadline && job.deadline <= new Date()) {
            throw new SubmissionError(409, 'JOB_DEADLINE_PASSED', 'The application deadline has passed.');
        }
        await tx.$queryRaw`SELECT id FROM resumes WHERE id = ${resumeId} FOR SHARE`;
        const resume = await tx.resume.findFirst({ where: { id: resumeId, userId, deletedAt: null } });
        if (!resume) throw new SubmissionError(404, 'RESUME_NOT_FOUND', 'Your resume was not found.');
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
        const analysis = await tx.aiAnalysis.create({ data: { applicationId: application.id, resumeId } });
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
        return { application, analysis, job, resume, notifications };
    });

    res.status(201).json(application);
    emitApplicationEvent('application:created', applicationEvent(application));
    publishNotifications(notifications);
    void analyzeApplication(analysis.id, application.id, job, resume).catch(error => {
        console.error('Could not record AI analysis outcome:', analysis.id, error instanceof Error ? error.name : 'UnknownError');
    });
});
function versionConflict(): never {
    throw new SubmissionError(409, 'VERSION_CONFLICT', 'The application has changed. Reload it and try again.');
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
            if (withdrawing) throw new SubmissionError(503, 'STATUS_NOT_CONFIGURED', 'The Withdrawn status is missing.');
            throw new SubmissionError(404, 'STATUS_NOT_FOUND', 'Kanban status not found.');
        }
        if (withdrawing ? current.status.isTerminal : current.status.name === 'Withdrawn' || destination.name === 'Withdrawn') {
            throw new SubmissionError(409, 'INVALID_STATUS_TRANSITION', 'This status transition is unavailable.');
        }
        if (current.statusId === destination.id) {
            throw new SubmissionError(409, 'STATUS_UNCHANGED', 'The application is already in this column.');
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
        const notifications = await tx.notification.createManyAndReturn({
            data: recipients.map(userId => ({
                userId, applicationId: id, type: withdrawing ? 'APPLICATION_WITHDRAWN' : 'STATUS_CHANGED',
                title: withdrawing ? 'Application withdrawn' : 'Application status changed',
                message: `${current.job.title}: ${destination.name}`,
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

applicationsRouter.post('/:id/withdraw', applicantOnly, async (req: AuthRequest, res) => {
    const id = positiveInt(req.params.id, 'id');
    const version: unknown = req.body?.version;
    if (version !== undefined && !isId(version)) {
        throw new SubmissionError(400, 'VALIDATION_FAILED', 'version must be a positive integer.');
    }
    const { application, notifications } = await changeStatus(id, req.user!, { kind: 'withdraw', version });
    res.json(application);
    emitApplicationEvent('application:withdrawn', applicationEvent(application));
    publishNotifications(notifications);
});

applicationsRouter.patch('/:id/status', async (req: AuthRequest, res) => {
    const user = req.user!;
    if (!isStaffRole(user.role)) throw new SubmissionError(403, 'FORBIDDEN', 'HR or admin access is required.');
    const id = positiveInt(req.params.id, 'id');
    const { statusId, version, comment } = req.body ?? {};
    if (!isId(statusId) || !isId(version) ||
        (comment !== undefined && (typeof comment !== 'string' || comment.length > 10_000 || comment.includes('\0')))) {
        throw new SubmissionError(400, 'VALIDATION_FAILED', 'Provide a status ID, version, and an optional comment up to 10000 characters.');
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

applicationsRouter.post('/:id/reanalyze', async (req: AuthRequest, res) => {
    const user = req.user!;
    if (!isStaffRole(user.role)) throw new SubmissionError(403, 'FORBIDDEN', 'HR or admin access is required.');
    const id = positiveInt(req.params.id, 'id');
    const { application, resume, analysis } = await prisma.$transaction(async tx => {
        const application = await tx.application.findUnique({
            where: { id },
            include: { job: { include: { skills: { include: { skill: true } }, recruiters: true } } },
        });
        if (!application) applicationNotFound();
        if (application.resumeId === null) throw new SubmissionError(400, 'RESUME_MISSING', 'Application has no resume to analyze.');
        await tx.$queryRaw`SELECT id FROM resumes WHERE id = ${application.resumeId} FOR SHARE`;
        const resume = await tx.resume.findFirst({ where: { id: application.resumeId, deletedAt: null } });
        if (!resume) throw new SubmissionError(400, 'RESUME_MISSING', 'Application has no resume to analyze.');
        const analysis = await tx.aiAnalysis.create({
            data: { applicationId: application.id, analysisStatus: 'PENDING' },
        });
        return { application, resume, analysis };
    });
    res.status(202).json(analysis);
    void analyzeApplication(analysis.id, application.id, application.job, resume);
});

applicationsRouter.use(submissionErrors);

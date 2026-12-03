import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import multer from 'multer';
import { Prisma } from './generated/prisma/client.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { analyzeApplication } from './resumeAnalysis.js';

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
resumesRouter.post('/', verifyToken, applicantOnly, (req, res, next) => {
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
    let resume;
    try {
        try {
            await handle.writeFile(file.buffer);
        } finally {
            await handle.close();
        }
        resume = await prisma.resume.create({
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
    } catch (error) {
        await unlink(filePath).catch(cleanupError => console.error('Resume cleanup failed:', cleanupError.code));
        throw error;
    }
    res.status(201).json({ resume });
});
resumesRouter.use(submissionErrors);

function isId(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export const applicationsRouter = Router();
applicationsRouter.post('/', verifyToken, applicantOnly, async (req: AuthRequest, res) => {
    const { jobId, resumeId, coverLetter } = req.body ?? {};
    if (!isId(jobId) || !isId(resumeId) ||
        (coverLetter !== undefined && (typeof coverLetter !== 'string' || coverLetter.length > 10_000 || coverLetter.includes('\0')))) {
        throw new SubmissionError(400, 'VALIDATION_FAILED', 'Provide a job ID, resume ID, and an optional cover letter up to 10000 characters.');
    }
    const userId = req.user!.sub;
    const { application, analysis, job, resume } = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR SHARE`;
        const job = await tx.job.findUnique({
            where: { id: jobId, status: 'OPEN' },
            include: { skills: { where: { isRequired: true }, include: { skill: true } }, recruiters: true },
        });
        if (!job) throw new SubmissionError(404, 'JOB_NOT_FOUND', 'Open job not found.');
        if (job.deadline && job.deadline <= new Date()) {
            throw new SubmissionError(409, 'JOB_DEADLINE_PASSED', 'The application deadline has passed.');
        }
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
        return { application, analysis, job, resume };
    });

    res.status(201).json(application);
    void analyzeApplication(analysis.id, application.id, job, resume).catch(error => {
        console.error('Could not record AI analysis outcome:', analysis.id, error instanceof Error ? error.name : 'UnknownError');
    });
});
applicationsRouter.use(submissionErrors);

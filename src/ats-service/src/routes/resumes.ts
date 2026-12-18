import { recordActivity } from '../activity.js';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, chmod, mkdir, open, unlink } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { parsePositiveInt, requireApplicant } from '../utils/validation.js';
import { publishNotifications } from '../websocket/events.js';
import { isStaffRole } from '../websocket/handlers.js';

const MAX_PDF_SIZE = 10 * 1024 * 1024;

const upload = multer({
    storage: multer.diskStorage({
        destination(_req, _file, callback) {
            const directory = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads');
            mkdir(directory, { recursive: true })
                .then(() => callback(null, directory))
                .catch(error => callback(error as Error, directory));
        },
        filename(_req, _file, callback) {
            callback(null, `${randomUUID()}.pdf`);
        },
    }),
    limits: { fileSize: MAX_PDF_SIZE, files: 1, fields: 0, parts: 1 },
    fileFilter(_req, file, callback) {
        if (file.mimetype !== 'application/pdf' || !/\.pdf$/i.test(file.originalname)) {
            callback(new ApiError(415, 'PDF_REQUIRED', 'Upload a PDF using the file field.'));
            return;
        }
        callback(null, true);
    },
});

async function hasValidPdfMarkers(filePath: string, fileSize: number): Promise<boolean> {
    if (fileSize < 10) return false;
    const handle = await open(filePath, 'r');
    try {
        const header = Buffer.alloc(10);
        const { bytesRead: headerBytes } = await handle.read(header, 0, header.length, 0);
        if (!/^%PDF-\d\.\d[\r\n]/.test(header.subarray(0, headerBytes).toString('latin1'))) {
            return false;
        }

        const tailLength = Math.min(1024, fileSize);
        const tail = Buffer.alloc(tailLength);
        const { bytesRead: tailBytes } = await handle.read(tail, 0, tailLength, fileSize - tailLength);
        return /%%EOF\s*$/.test(tail.subarray(0, tailBytes).toString('latin1'));
    } finally {
        await handle.close();
    }
}

async function computeFileSha256(filePath: string): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(filePath)) {
        hash.update(chunk);
    }
    return hash.digest('hex');
}

export const resumesRouter = Router();
resumesRouter.use(verifyToken);

resumesRouter.post('/', requireApplicant, (req, res, next) => {
    upload.single('file')(req, res, error => {
        if (error instanceof ApiError) return next(error);
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            return next(new ApiError(413, 'PDF_TOO_LARGE', 'PDFs must be at most 10 MiB.'));
        }
        if (error) return next(new ApiError(400, 'INVALID_UPLOAD', 'Send one PDF in the file field.'));
        next();
    });
}, async (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
        throw new ApiError(400, 'INVALID_PDF', 'A PDF with a valid header and end marker is required.');
    }

    let result;
    try {
        await chmod(file.path, 0o600);
        if (!(await hasValidPdfMarkers(file.path, file.size))) {
            throw new ApiError(400, 'INVALID_PDF', 'A PDF with a valid header and end marker is required.');
        }

        const fileHash = await computeFileSha256(file.path);
        result = await prisma.$transaction(async tx => {
            const resume = await tx.resume.create({
                data: {
                    userId: req.user!.sub,
                    originalFilename: file.originalname,
                    storagePath: file.filename,
                    mimeType: file.mimetype,
                    fileSize: file.size,
                    fileHash,
                    extraction: { create: {} },
                },
                select: { id: true, userId: true, originalFilename: true, uploadedAt: true },
            });
            await recordActivity(tx, {
                userId: resume.userId, action: 'RESUME_UPLOADED', entityType: 'resume', entityId: resume.id,
            });
            const notification = await tx.notification.create({
                data: { userId: resume.userId, type: 'RESUME_UPLOADED', title: 'Resume uploaded', message: resume.originalFilename },
            });
            return { resume, notification };
        });
    } catch (error) {
        await unlink(file.path).catch(cleanupError => {
            if (cleanupError.code !== 'ENOENT') {
                console.error('Resume cleanup failed:', cleanupError.code);
            }
        });
        throw error;
    }
    publishNotifications([result.notification]);
    res.status(201).json({ resume: result.resume });
});

resumesRouter.get('/', requireApplicant, async (req: AuthRequest, res) => {
    const items = await prisma.resume.findMany({
        where: { userId: req.user!.sub, deletedAt: null },
        orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, userId: true, originalFilename: true, uploadedAt: true, fileSize: true },
    });
    res.json({ items });
});

resumesRouter.delete('/:id', async (req: AuthRequest, res) => {
    const user = req.user!;
    const id = parsePositiveInt(req.params.id, 'id');
    const { notification, path } = await prisma.$transaction(async tx => {
        const [resume] = await tx.resume.updateManyAndReturn({
            where: { id, deletedAt: null, userId: user.role === 'ROLE_ADMIN' ? undefined : user.sub },
            data: { deletedAt: new Date() },
        });
        if (!resume) throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume not found.');
        if (basename(resume.storagePath) !== resume.storagePath) {
            throw new ApiError(500, 'INVALID_STORAGE_PATH', 'Invalid resume path.');
        }
        const path = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads', resume.storagePath);
        await tx.application.updateMany({ where: { resumeId: id }, data: { resumeId: null } });
        await tx.aiAnalysis.updateMany({ where: { resumeId: id }, data: { resumeId: null } });
        await tx.resumeExtraction.deleteMany({ where: { resumeId: id } });
        await recordActivity(tx, { userId: user.sub, action: 'RESUME_DELETED', entityType: 'resume', entityId: id });
        const notification = await tx.notification.create({
            data: { userId: resume.userId, type: 'RESUME_DELETED', title: 'Resume deleted', message: resume.originalFilename },
        });
        return { notification, path };
    });
    publishNotifications([notification]);
    await unlink(path).catch(error => {
        if (error.code !== 'ENOENT') {
            console.error('Resume file cleanup failed:', error.code);
        }
    });
    res.status(204).end();
});

resumesRouter.get('/:id/download', async (req: AuthRequest, res) => {
    const user = req.user!;
    const id = parsePositiveInt(req.params.id, 'id');
    const resume = await prisma.resume.findFirst({
        where: { id, deletedAt: null, userId: isStaffRole(user.role) ? undefined : user.sub },
        select: { id: true, originalFilename: true, storagePath: true, mimeType: true },
    });
    if (!resume) throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume not found.');

    const uploadRoot = resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads');
    const filePath = resolve(uploadRoot, resume.storagePath);
    if (!filePath.startsWith(uploadRoot + '/')) {
        throw new ApiError(404, 'RESUME_NOT_FOUND', 'Resume file not found.');
    }
    try {
        await access(filePath);
    } catch {
        throw new ApiError(404, 'RESUME_FILE_MISSING', 'Resume file is not available on disk.');
    }

    const safeName = basename(resume.originalFilename).replace(/["\r\n]/g, '_');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', resume.mimeType || 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.sendFile(filePath);
});

resumesRouter.use(createErrorHandler({
    notFound: { code: 'RESUME_NOT_FOUND', message: 'Resume not found.' },
    passThroughUnknown: true,
}));

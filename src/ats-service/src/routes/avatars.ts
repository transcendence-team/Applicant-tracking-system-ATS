import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { isStaffUser, UUID_REGEX, validationError } from '../utils/validation.js';

const upload = multer({ limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });
const directory = () => join(process.env.RESUME_UPLOAD_DIR ?? 'uploads', 'avatars');
// Callers must pass a validated UUID (from JWT sub or UUID_REGEX check).
const avatarPath = (userId: string) => join(directory(), userId.toLowerCase());

function mime(data: Buffer) {
    if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
    if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
    if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
}

async function validPhoto(file: Express.Multer.File) {
    if (mime(file.buffer) !== file.mimetype) return false;
    try {
        // Reject truncated/corrupt images while allowing benign EXIF/iCCP warnings from real cameras.
        const image = sharp(file.buffer, { limitInputPixels: 16_777_216, failOn: 'truncated' });
        const metadata = await image.metadata();
        if ((metadata.pages ?? 1) > 1 || 'image/' + metadata.format !== file.mimetype) return false;
        // Stream-decode pixels via stats() to detect truncation without allocating a 64 MiB raw buffer.
        await image.stats();
        return true;
    } catch {
        return false;
    }
}

function missing(error: NodeJS.ErrnoException): never {
    if (error.code === 'ENOENT') throw new ApiError(404, 'AVATAR_NOT_FOUND', 'Avatar not found.');
    throw error;
}

async function sendAvatar(res: Response, userId: string) {
    let data: Buffer;
    try {
        data = await readFile(avatarPath(userId));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            res.set('Cache-Control', 'private, no-store');
            res.status(204).end();
            return;
        }
        throw error;
    }
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.type(mime(data) ?? 'application/octet-stream').send(data);
}

export const avatarsRouter = Router();
avatarsRouter.use(verifyToken);
avatarsRouter.post('/', (req, res, next) => {
    upload.single('file')(req, res, error => {
        if (!error) return next();
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            return next(new ApiError(413, 'IMAGE_TOO_LARGE', 'Maximum size is 5 MiB.'));
        }
        next(new ApiError(400, 'INVALID_UPLOAD', 'Upload one image in the file field.'));
    });
}, async (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
        throw new ApiError(400, 'INVALID_UPLOAD', 'Upload one image in the file field.');
    }
    if (!(await validPhoto(file))) {
        throw new ApiError(415, 'INVALID_IMAGE', 'Expected a valid static PNG, JPEG or WebP image up to 16 megapixels.');
    }
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    const temporary = join(directory(), randomUUID() + '.tmp');
    try {
        await writeFile(temporary, file.buffer, { mode: 0o600, flag: 'wx' });
        await rename(temporary, avatarPath(req.user!.sub));
    } finally {
        await rm(temporary, { force: true });
    }
    res.status(201).json({ mimeType: file.mimetype, fileSize: file.size });
});

avatarsRouter.get('/', async (req: AuthRequest, res) => {
    await sendAvatar(res, req.user!.sub);
});

avatarsRouter.get('/:userId', async (req: AuthRequest, res) => {
    const rawUserId = req.params.userId;
    if (typeof rawUserId !== 'string' || !UUID_REGEX.test(rawUserId)) {
        validationError('userId must be a UUID.');
    }
    const targetUserId = rawUserId.toLowerCase();
    if (!isStaffUser(req.user) && req.user!.sub.toLowerCase() !== targetUserId) {
        throw new ApiError(403, 'FORBIDDEN', 'HR or admin access is required.');
    }
    await sendAvatar(res, targetUserId);
});

avatarsRouter.delete('/', async (req: AuthRequest, res) => {
    await unlink(avatarPath(req.user!.sub)).catch(missing);
    res.status(204).end();
});

avatarsRouter.use(createErrorHandler({ passThroughUnknown: true }));

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';

const upload = multer({ limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });
const directory = () => join(process.env.RESUME_UPLOAD_DIR ?? 'uploads', 'avatars');
// JWT verification enforces a UUID subject. Each user owns exactly one image.
const avatar = (req: AuthRequest) => join(directory(), req.user!.sub.toLowerCase());

function mime(data: Buffer) {
    if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
    if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
    if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
}

async function validPhoto(file: Express.Multer.File) {
    if (mime(file.buffer) !== file.mimetype) return false;
    try {
        // Bound decoded size independently of the compressed upload limit.
        const image = sharp(file.buffer, { limitInputPixels: 16_777_216, failOn: 'warning' });
        const metadata = await image.metadata();
        if ((metadata.pages ?? 1) > 1 || 'image/' + metadata.format !== file.mimetype) return false;
        // Reading the header alone cannot detect truncated pixel data.
        await image.raw().toBuffer();
        return true;
    } catch {
        return false;
    }
}

function missing(error: NodeJS.ErrnoException): never {
    if (error.code === 'ENOENT') throw new ApiError(404, 'AVATAR_NOT_FOUND', 'Avatar not found.');
    throw error;
}

export const avatarsRouter = Router();
avatarsRouter.use(verifyToken);
avatarsRouter.post('/', (req, res, next) => {
    upload.single('file')(req, res, error => {
        if (!error) return next();
        if (error.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'IMAGE_TOO_LARGE', 'Maximum size is 5 MiB.'));
        next(new ApiError(400, 'INVALID_UPLOAD', 'Upload one image in the file field.'));
    });
}, async (req: AuthRequest, res) => {
    const file = req.file;
    if (!file || !(await validPhoto(file))) {
        throw new ApiError(415, 'INVALID_IMAGE', 'Expected a valid static PNG, JPEG or WebP image up to 16 megapixels.');
    }
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    const temporary = join(directory(), randomUUID() + '.tmp');
    try {
        await writeFile(temporary, file.buffer, { mode: 0o600, flag: 'wx' });
        await rename(temporary, avatar(req));
    } finally {
        await rm(temporary, { force: true });
    }
    res.status(201).json({ mimeType: file.mimetype, fileSize: file.size });
});

avatarsRouter.get('/', async (req: AuthRequest, res) => {
    const data = await readFile(avatar(req)).catch(missing);
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.type(mime(data) ?? 'application/octet-stream').send(data);
});

avatarsRouter.delete('/', async (req: AuthRequest, res) => {
    await unlink(avatar(req)).catch(missing);
    res.status(204).end();
});

avatarsRouter.use(createErrorHandler({ passThroughUnknown: true }));

import { Router } from 'express';
import multer from 'multer';
import { recordActivity } from './activity.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { publishNotifications, saveNotifications } from './notificationDelivery.js';
import { prisma } from './prisma.js';

const uploadAvatar = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single('file');

function imageType(bytes: Buffer) {
    if (bytes.length >= 45 &&
        bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
        bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR' &&
        bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0 &&
        bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'))) {
        return 'image/png';
    }
    if (bytes.length >= 11 && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) &&
        bytes.subarray(-2).equals(Buffer.from('ffd9', 'hex'))) return 'image/jpeg';
    if (bytes.length >= 21 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.readUInt32LE(4) === bytes.length - 8 && bytes.toString('ascii', 8, 12) === 'WEBP' &&
        ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16)) &&
        bytes.readUInt32LE(16) > 0 && bytes.readUInt32LE(16) <= bytes.length - 20) return 'image/webp';
}

export const avatarsRouter = Router();
avatarsRouter.use(verifyToken);

avatarsRouter.get('/', async (req: AuthRequest, res) => {
    const avatar = await prisma.avatar.findUnique({ where: { userId: req.user!.sub } });
    if (!avatar) {
        res.status(404).json({ error: 'AVATAR_NOT_FOUND', message: 'Avatar not found.' });
        return;
    }
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.type(avatar.mimeType).send(Buffer.from(avatar.content));
});

avatarsRouter.post('/', (req, res, next) => {
    uploadAvatar(req, res, error => {
        if (!error) return next();
        const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
        res.status(tooLarge ? 413 : 400).json({
            error: tooLarge ? 'AVATAR_TOO_LARGE' : 'INVALID_UPLOAD',
            message: tooLarge ? 'Avatars must be at most 5 MiB.' : 'Send one image in the file field.',
        });
    });
}, async (req: AuthRequest, res) => {
    const file = req.file;
    const mimeType = file && imageType(file.buffer);
    if (!file || !mimeType || mimeType !== file.mimetype) {
        res.status(415).json({ error: 'INVALID_IMAGE', message: 'Upload a PNG, JPEG, or WebP image.' });
        return;
    }

    const userId = req.user!.sub.toLowerCase();
    const { replacing, notifications } = await prisma.$transaction(async tx => {
        // Serialize writes for this account even when no avatar row exists yet.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
        const existing = await tx.avatar.findUnique({ where: { userId }, select: { userId: true } });
        const content = new Uint8Array(file.buffer);
        await tx.avatar.upsert({
            where: { userId }, create: { userId, mimeType, content }, update: { mimeType, content },
        });
        const action = existing ? 'AVATAR_UPDATED' : 'AVATAR_UPLOADED';
        await recordActivity(tx, { userId, action, entityType: 'avatar' });
        const notifications = await saveNotifications(tx, [userId], {
            type: action, title: existing ? 'Avatar updated' : 'Avatar uploaded',
        });
        return { replacing: Boolean(existing), notifications };
    });
    publishNotifications(notifications);
    res.status(replacing ? 200 : 201).json({ mimeType, size: file.size, url: '/api/ats/avatars' });
});

avatarsRouter.delete('/', async (req: AuthRequest, res) => {
    const userId = req.user!.sub.toLowerCase();
    const notifications = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
        const { count } = await tx.avatar.deleteMany({ where: { userId } });
        if (!count) return null;
        await recordActivity(tx, { userId, action: 'AVATAR_DELETED', entityType: 'avatar' });
        return saveNotifications(tx, [userId], { type: 'AVATAR_DELETED', title: 'Avatar deleted' });
    });
    if (!notifications) {
        res.status(404).json({ error: 'AVATAR_NOT_FOUND', message: 'Avatar not found.' });
        return;
    }
    publishNotifications(notifications);
    res.status(204).end();
});

import { Router } from 'express';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { emitNotificationDeleted, emitNotificationRead } from './websocket/events.js';

function positiveInt(value: unknown, max: number): number | undefined {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return;
    const number = Number(value);
    if (number >= 1 && number <= max) return number;
}

export const notificationsRouter = Router();
notificationsRouter.use(verifyToken);

notificationsRouter.get('/', async (req: AuthRequest, res) => {
    const page = positiveInt(req.query.page ?? '1', 100_000);
    const limit = positiveInt(req.query.limit ?? '20', 100);
    if (page === undefined || limit === undefined) {
        res.status(400).json({ error: 'VALIDATION_FAILED', message: 'Provide a positive page and a limit from 1 to 100.' });
        return;
    }

    const where = { userId: req.user!.sub };
    const [items, total, unreadCount] = await prisma.$transaction([
        prisma.notification.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.notification.count({ where }),
        prisma.notification.count({ where: { ...where, isRead: false } }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, unreadCount, page, limit });
});

notificationsRouter.patch('/read-all', async (req: AuthRequest, res) => {
    const userId = req.user!.sub;
    const readAt = new Date().toISOString();
    const { count } = await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true, readAt },
    });

    if (count > 0) emitNotificationRead(userId, { all: true, readAt });
    res.json({ updatedCount: count, readAt: count > 0 ? readAt : null });
});

notificationsRouter.patch('/:id/read', async (req: AuthRequest, res) => {
    const id = positiveInt(req.params.id, 2_147_483_647);
    if (id === undefined) {
        res.status(400).json({ error: 'VALIDATION_FAILED', message: 'Notification ID must be a positive integer.' });
        return;
    }

    const userId = req.user!.sub;
    const readAt = new Date().toISOString();
    const where = { id, userId };
    const [updated] = await prisma.notification.updateManyAndReturn({
        where: { ...where, isRead: false },
        data: { isRead: true, readAt },
    });
    const notification = updated ?? await prisma.notification.findFirst({ where });
    if (!notification) {
        res.status(404).json({ error: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' });
        return;
    }

    if (updated) emitNotificationRead(userId, { notificationId: id, readAt });
    res.json(notification);
});

notificationsRouter.delete('/:id', async (req: AuthRequest, res) => {
    const id = positiveInt(req.params.id, 2_147_483_647);
    if (id === undefined) {
        res.status(400).json({ error: 'VALIDATION_FAILED', message: 'Notification ID must be a positive integer.' });
        return;
    }
    const userId = req.user!.sub;
    const { count } = await prisma.notification.deleteMany({ where: { id, userId } });
    if (!count) {
        res.status(404).json({ error: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' });
        return;
    }
    emitNotificationDeleted(userId, id);
    res.status(204).end();
});

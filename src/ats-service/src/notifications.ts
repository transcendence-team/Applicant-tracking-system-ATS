import { Router } from 'express';
import { ApiError, createErrorHandler } from './middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from './middleware/verifyToken.js';
import { prisma } from './prisma.js';
import { emitNotificationRead } from './websocket/events.js';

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
        throw new ApiError(400, 'VALIDATION_FAILED', 'Provide a positive page and a limit from 1 to 100.');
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
        throw new ApiError(400, 'VALIDATION_FAILED', 'Notification ID must be a positive integer.');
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
        throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    }

    if (updated) emitNotificationRead(userId, { notificationId: id, readAt });
    res.json(notification);
});

notificationsRouter.use(createErrorHandler({
    notFound: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' },
    passThroughUnknown: true,
}));

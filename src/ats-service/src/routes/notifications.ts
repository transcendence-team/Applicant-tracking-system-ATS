import { Router } from 'express';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { parsePagination, parseQueryPositiveInt } from '../utils/validation.js';
import { emitNotificationRead, emitNotificationDeleted } from '../websocket/events.js';

export const notificationsRouter = Router();
notificationsRouter.use(verifyToken);

notificationsRouter.get('/', async (req: AuthRequest, res) => {
    const { page, limit } = parsePagination(req.query);
    const isReadQuery = req.query.isRead;
    if (isReadQuery !== undefined && isReadQuery !== 'true' && isReadQuery !== 'false') {
        throw new ApiError(400, 'VALIDATION_FAILED', 'isRead must be true or false.');
    }

    const where = {
        userId: req.user!.sub,
        isRead: isReadQuery === undefined ? undefined : isReadQuery === 'true',
    };
    const [items, total, unreadCount, readCount] = await prisma.$transaction([
        prisma.notification.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.notification.count({ where }),
        prisma.notification.count({ where: { userId: req.user!.sub, isRead: false } }),
        prisma.notification.count({ where: { userId: req.user!.sub, isRead: true } }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, unreadCount, readCount, page, limit, totalPages: Math.ceil(total / limit) });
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
    const id = parseQueryPositiveInt(req.params.id, 'id');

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

notificationsRouter.delete('/read', async (req: AuthRequest, res) => {
    const userId = req.user!.sub;
    const deletedAt = new Date().toISOString();
    const { count } = await prisma.notification.deleteMany({ where: { userId, isRead: true } });
    if (count > 0) emitNotificationDeleted(userId, { allRead: true, deletedAt });
    res.json({ deletedCount: count, deletedAt: count > 0 ? deletedAt : null });
});

notificationsRouter.delete('/:id', async (req: AuthRequest, res) => {
    const id = parseQueryPositiveInt(req.params.id, 'id');
    const userId = req.user!.sub;
    const { count } = await prisma.notification.deleteMany({ where: { id, userId } });
    if (!count) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    emitNotificationDeleted(userId, { notificationId: id, deletedAt: new Date().toISOString() });
    res.status(204).end();
});

notificationsRouter.use(createErrorHandler({
    notFound: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' },
    passThroughUnknown: true,
}));

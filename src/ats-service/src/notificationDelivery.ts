import type { Notification, Prisma } from './generated/prisma/client.js';
import { emitNotification } from './websocket/events.js';

export function saveNotifications(
    tx: Prisma.TransactionClient,
    recipients: string[],
    data: Omit<Prisma.NotificationCreateManyInput, 'userId'>,
) {
    return tx.notification.createManyAndReturn({
        data: [...new Set(recipients.map(id => id.toLowerCase()))].map(userId => ({ ...data, userId })),
    });
}

export function publishNotifications(notifications: Notification[]) {
    for (const notification of notifications) {
        emitNotification({ ...notification, createdAt: notification.createdAt.toISOString() });
    }
}

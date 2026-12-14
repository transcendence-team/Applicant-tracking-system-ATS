import { emitNotification } from './websocket/events.js';
import type { NotificationPayload } from './websocket/types.js';

export function publishNotifications(notifications: (Omit<NotificationPayload, 'createdAt'> & { createdAt: Date })[]) {
    for (const notification of notifications) {
        emitNotification({ ...notification, createdAt: notification.createdAt.toISOString() });
    }
}

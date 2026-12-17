import { websocketEventsTotal } from '../metrics.js';
import { STAFF_ROOM, jobRoom, userRoom } from './handlers.js';
import { disconnectUserSockets, getWebSocketServer } from './index.js';
import type {
    AiAnalysisEventPayload,
    ApplicationDeletedPayload,
    ApplicationEventPayload,
    ApplicationMovedPayload,
    JobEventPayload,
    NotificationDeletedPayload,
    NotificationPayload,
    NotificationReadPayload,
    ServerToClientEvents,
} from './types.js';

export { disconnectUserSockets };

/**
 * Emits an event to one or more Socket.io rooms in a single call so sockets
 * belonging to multiple target rooms receive the payload only once.
 */
function emitToRooms<E extends keyof ServerToClientEvents>(
    rooms: string[],
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
): void {
    const io = getWebSocketServer();
    if (!io || rooms.length === 0) return;

    let target = io.to(rooms[0]);
    for (let i = 1; i < rooms.length; i++) {
        target = target.to(rooms[i]);
    }
    websocketEventsTotal.inc({ event: String(event) });
    target.emit(event, ...args);
}

/**
 * Emits a typed event directly to a specific user's personal room.
 */
export function emitToUser<E extends keyof ServerToClientEvents>(
    userId: string,
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
): void {
    emitToRooms([userRoom(userId)], event, ...args);
}

/**
 * Emits a typed event to all connected HR and Admin sockets.
 */
export function emitToStaff<E extends keyof ServerToClientEvents>(
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
): void {
    emitToRooms([STAFF_ROOM], event, ...args);
}

/**
 * Emits a job posting lifecycle event. Public OPEN jobs broadcast to all
 * connected clients, while non-OPEN jobs stay scoped to HR/Admin sockets.
 */
export function emitJobEvent(
    event: 'job:created' | 'job:updated' | 'job:deleted',
    payload: JobEventPayload,
    wasOpen = false,
): void {
    const io = getWebSocketServer();
    if (!io) return;

    if (payload.status === 'OPEN' || wasOpen) {
        websocketEventsTotal.inc({ event });
        io.emit(event, payload);
        return;
    }
    emitToStaff(event, payload);
}

/**
 * Broadcasts application creation or withdrawal to the job Kanban room,
 * HR staff room, and the applicant's personal room without duplicate delivery.
 */
export function emitApplicationEvent(
    event: 'application:created' | 'application:withdrawn',
    payload: ApplicationEventPayload,
): void {
    emitToRooms(
        [jobRoom(payload.jobId), STAFF_ROOM, userRoom(payload.userId)],
        event,
        payload,
    );
}

/**
 * Broadcasts a Kanban column transition to job watchers, staff, and the applicant.
 */
export function emitApplicationMoved(payload: ApplicationMovedPayload): void {
    emitToRooms(
        [jobRoom(payload.jobId), STAFF_ROOM, userRoom(payload.userId)],
        'application:moved',
        payload,
    );
}

/**
 * Broadcasts permanent application removal to affected job Kanban watchers
 * and HR staff so open boards drop deleted cards live (kept private from applicants).
 */
export function emitApplicationDeleted(payload: ApplicationDeletedPayload): void {
    emitToRooms([jobRoom(payload.jobId), STAFF_ROOM], 'application:deleted', payload);
}

/**
 * Cleans up WebSocket state after a user account is deleted: force-disconnects
 * all active sockets for the user and broadcasts `application:deleted` to affected
 * job Kanban rooms and HR staff so open boards drop removed cards live.
 */
export function cleanupDeletedUserSockets(
    userId: string,
    deletedApplications: ReadonlyArray<{ id: number; jobId: number }> = [],
    deletedAt = new Date().toISOString(),
): void {
    const normalizedUserId = userId.trim().toLowerCase();
    if (!normalizedUserId) return;

    disconnectUserSockets(normalizedUserId);
    for (const application of deletedApplications) {
        emitApplicationDeleted({
            applicationId: application.id,
            jobId: application.jobId,
            userId: normalizedUserId,
            deletedAt,
        });
    }
}

/**
 * Broadcasts AI parsing/evaluation progress or completion to HR staff and
 * active job pipeline subscribers (kept private from applicants).
 */
export function emitAiAnalysisEvent(
    event: 'ai:analysis_started' | 'ai:analysis_ready' | 'ai:analysis_failed',
    payload: AiAnalysisEventPayload,
): void {
    emitToRooms([jobRoom(payload.jobId), STAFF_ROOM], event, payload);
}

/**
 * Pushes a newly created notification to the recipient user's personal room.
 */
export function emitNotification(payload: NotificationPayload): void {
    emitToUser(payload.userId, 'notification:new', payload);
}

/**
 * Serializes and emits persisted Prisma notification records after a commit.
 */
export function publishNotifications(
    notifications: (Omit<NotificationPayload, 'createdAt'> & { createdAt: Date })[],
): void {
    for (const notification of notifications) {
        emitNotification({ ...notification, createdAt: notification.createdAt.toISOString() });
    }
}

/**
 * Syncs notification read state across all active connections for a user.
 */
export function emitNotificationRead(userId: string, payload: NotificationReadPayload): void {
    emitToUser(userId, 'notification:read', payload);
}

/**
 * Syncs notification deletion across all active connections for a user.
 */
export function emitNotificationDeleted(userId: string, payload: NotificationDeletedPayload): void {
    emitToUser(userId, 'notification:deleted', payload);
}
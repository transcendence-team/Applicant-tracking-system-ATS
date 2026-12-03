import type { Socket } from 'socket.io';
import {
    extractBearerToken,
    verifyJwt,
    type UserRole,
} from '../middleware/verifyToken.js';
import type {
    ClientToServerEvents,
    InterServerEvents,
    ServerToClientEvents,
    SocketData,
    SubscribeAck,
} from './types.js';

const MAX_INT = 2_147_483_647;

/** Shared room joined automatically by all authenticated HR and Admin sockets. */
export const STAFF_ROOM = 'role:hr';

/** Strongly typed Socket.io client connection carrying verified user metadata. */
export type AtsSocket = Socket<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
>;

/**
 * Returns the personal room name for a user UUID, normalized to lowercase
 * so UUID casing differences between services never drop user events.
 */
export function userRoom(userId: string): string {
    return `user:${userId.trim().toLowerCase()}`;
}

/**
 * Returns the Kanban pipeline room name for a specific job ID.
 */
export function jobRoom(jobId: number): string {
    return `job:${jobId}`;
}

/**
 * Returns true when the role belongs to HR staff or platform administrators.
 */
export function isStaffRole(role: UserRole): boolean {
    return role === 'ROLE_HR' || role === 'ROLE_ADMIN';
}

/**
 * Extracts a JWT from Socket.io's handshake auth payload (used by browsers)
 * or falls back to the Authorization Bearer header (used by Node/API clients).
 */
function extractHandshakeToken(socket: AtsSocket): string | undefined {
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === 'string') {
        const trimmed = authToken.trim();
        if (trimmed.length > 0) {
            return /^Bearer\s/i.test(trimmed) ? extractBearerToken(trimmed) : trimmed;
        }
    }
    return extractBearerToken(socket.handshake.headers['authorization']);
}

/**
 * Validates that a client-supplied jobId is a positive 32-bit PostgreSQL integer.
 */
function isValidJobId(jobId: unknown): jobId is number {
    return typeof jobId === 'number' && Number.isInteger(jobId) && jobId >= 1 && jobId <= MAX_INT;
}

/**
 * Safely invokes an optional Socket.io acknowledgement callback when provided as a function.
 */
function sendAck(callback: unknown, payload: SubscribeAck): void {
    if (typeof callback === 'function') {
        (callback as (ack: SubscribeAck) => void)(payload);
    }
}

/**
 * Socket.io handshake middleware that verifies RS256 JWT credentials
 * before allowing a client to establish a connection or join any rooms.
 */
export function authenticateSocket(socket: AtsSocket, next: (err?: Error) => void): void {
    const token = extractHandshakeToken(socket);
    if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
    }

    try {
        socket.data.user = verifyJwt(token);
        next();
    } catch {
        next(new Error('UNAUTHORIZED'));
    }
}

/**
 * Joins default personal/role rooms for an authenticated socket and binds
 * RBAC-protected handlers for subscribing to and leaving job Kanban rooms.
 */
export function registerSocketHandlers(socket: AtsSocket): void {
    const { user } = socket.data;

    void socket.join(userRoom(user.sub));
    if (isStaffRole(user.role)) {
        void socket.join(STAFF_ROOM);
    }

    socket.on('job:subscribe', (jobId: number, callback?: (ack: SubscribeAck) => void) => {
        if (!isValidJobId(jobId)) {
            sendAck(callback, {
                ok: false,
                error: 'VALIDATION_FAILED',
                message: 'jobId must be a positive integer.',
            });
            return;
        }
        if (!isStaffRole(user.role)) {
            sendAck(callback, {
                ok: false,
                error: 'FORBIDDEN',
                message: 'HR or admin access is required to subscribe to job pipelines.',
            });
            return;
        }

        const room = jobRoom(jobId);
        void socket.join(room);
        sendAck(callback, { ok: true, room });
    });

    socket.on('job:unsubscribe', (jobId: number, callback?: (ack: SubscribeAck) => void) => {
        if (!isValidJobId(jobId)) {
            sendAck(callback, {
                ok: false,
                error: 'VALIDATION_FAILED',
                message: 'jobId must be a positive integer.',
            });
            return;
        }

        const room = jobRoom(jobId);
        void socket.leave(room);
        sendAck(callback, { ok: true, room });
    });
}

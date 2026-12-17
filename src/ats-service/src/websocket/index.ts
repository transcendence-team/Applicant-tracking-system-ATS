import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { websocketConnectionsActive } from '../metrics.js';
import { authenticateSocket, registerSocketHandlers, userRoom } from './handlers.js';
import type {
    ClientToServerEvents,
    InterServerEvents,
    ServerToClientEvents,
    SocketData,
} from './types.js';

/** Typed Socket.io server instance used across ats-api. */
export type AtsServer = Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
>;

let io: AtsServer | null = null;

/**
 * Resolves allowed CORS origins from CORS_ORIGIN (comma-separated) or allows all in dev.
 */
function resolveCorsOrigin(): string | string[] {
    const raw = process.env.CORS_ORIGIN?.trim();
    if (!raw) return '*';
    const origins = raw.split(',').map(origin => origin.trim()).filter(Boolean);
    return origins.length === 1 ? origins[0] : origins;
}

/**
 * Attaches a Socket.io server at /api/ats/ws to the given HTTP server
 * and wires RS256 handshake auth plus room handlers.
 */
export function initWebSocket(httpServer: HttpServer): AtsServer {
    if (io) return io;

    io = new Server<
        ClientToServerEvents,
        ServerToClientEvents,
        InterServerEvents,
        SocketData
    >(httpServer, {
        path: '/api/ats/ws',
        cors: {
            origin: resolveCorsOrigin(),
            methods: ['GET', 'POST'],
        },
    });

    io.use(authenticateSocket);
    io.on('connection', socket => {
        websocketConnectionsActive.inc();
        socket.on('disconnect', () => {
            websocketConnectionsActive.dec();
        });
        registerSocketHandlers(socket);
    });

    return io;
}

/**
 * Returns the active Socket.io server, or null when WebSockets are not initialized.
 */
export function getWebSocketServer(): AtsServer | null {
    return io;
}

/**
 * Force-disconnects all active Socket.io connections in a user's personal room
 * across all open tabs/devices (e.g., when a user account is deleted).
 */
export function disconnectUserSockets(userId: string): void {
    if (!io) return;
    const trimmed = userId.trim();
    if (!trimmed) return;
    io.in(userRoom(trimmed)).disconnectSockets(true);
}

/**
 * Disconnects active sockets and closes the Socket.io server cleanly for shutdown or tests.
 */
export async function closeWebSocket(): Promise<void> {
    if (!io) return;

    const server = io;
    io = null;
    server.disconnectSockets(true);
    websocketConnectionsActive.set(0);

    await new Promise<void>((resolve, reject) => {
        server.close(err => {
            if (err && (err as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING') {
                reject(err);
                return;
            }
            resolve();
        });
    });
}

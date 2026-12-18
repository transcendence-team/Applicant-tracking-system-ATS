import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import type { UserRole } from '../src/middleware/verifyToken.js';
import {
    cleanupDeletedUserSockets,
    emitAiAnalysisEvent,
    emitApplicationMoved,
    emitJobEvent,
    emitNotification,
    emitNotificationDeleted,
} from '../src/websocket/events.js';
import { closeWebSocket, disconnectUserSockets, initWebSocket } from '../src/websocket/index.js';
import type {
    ApplicationDeletedPayload,
    ClientToServerEvents,
    NotificationDeletedPayload,
    ServerToClientEvents,
    SubscribeAck,
} from '../src/websocket/types.js';

type TypedClient = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const OTHER_RSA = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const HR_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_UUID = '22222222-2222-4222-8222-222222222222';
const APPLICANT_A_UUID = '33333333-3333-4333-8333-333333333333';
const APPLICANT_B_UUID = '44444444-4444-4444-8444-444444444444';

let httpServer: HttpServer;
let baseUrl: string;
const activeClients: TypedClient[] = [];

/** Signs an RS256 test JWT with the ephemeral in-memory private key. */
function signToken(
    payload: Record<string, unknown>,
    options: jwt.SignOptions = {},
    key: string = privateKey,
): string {
    return jwt.sign(payload, key, { algorithm: 'RS256', expiresIn: '1h', ...options });
}

/** Creates a test JWT for a given user UUID and role. */
function userToken(sub: string, role: UserRole): string {
    return signToken({ sub, email: `${role.toLowerCase()}@example.com`, role });
}

/** Connects a Socket.io client to /api/ats/ws and tracks it for cleanup. */
function connectClient(options: {
    token?: string;
    extraHeaders?: Record<string, string>;
}): Promise<TypedClient> {
    return new Promise((resolve, reject) => {
        const client: TypedClient = createClient(baseUrl, {
            path: '/api/ats/ws',
            transports: ['websocket'],
            reconnection: false,
            auth: options.token !== undefined ? { token: options.token } : undefined,
            extraHeaders: options.extraHeaders,
        });
        activeClients.push(client);

        client.once('connect', () => resolve(client));
        client.once('connect_error', err => reject(err));
    });
}

/** Waits for a single occurrence of a typed server event with a safety timeout. */
function waitForEvent<E extends keyof ServerToClientEvents>(
    client: TypedClient,
    event: E,
    timeoutMs = 1000,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`Timed out waiting for event "${String(event)}"`));
        }, timeoutMs);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        client.once(event as any, (payload: Parameters<ServerToClientEvents[E]>[0]) => {
            clearTimeout(timer);
            resolve(payload);
        });
    });
}

/** Asserts that a specific event is NOT received within the observation window. */
function expectNoEvent<E extends keyof ServerToClientEvents>(
    client: TypedClient,
    event: E,
    waitMs = 100,
): Promise<void> {
    return new Promise((resolve, reject) => {
        const onEvent = () => {
            clearTimeout(timer);
            reject(new Error(`Unexpected "${String(event)}" event received`));
        };
        const timer = setTimeout(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            client.off(event as any, onEvent);
            resolve();
        }, waitMs);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        client.once(event as any, onEvent);
    });
}

/** Sends a job:subscribe or job:unsubscribe request and resolves with its ack. */
function emitRoomAction(
    client: TypedClient,
    action: 'job:subscribe' | 'job:unsubscribe',
    jobId: number,
): Promise<SubscribeAck> {
    return new Promise(resolve => {
        client.emit(action, jobId, ack => resolve(ack));
    });
}

/** Waits for a Socket.io client to disconnect and resolves with the disconnect reason. */
function waitForDisconnect(client: TypedClient, timeoutMs = 1000): Promise<string> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error('Timed out waiting for socket disconnect'));
        }, timeoutMs);

        client.once('disconnect', reason => {
            clearTimeout(timer);
            resolve(reason);
        });
    });
}

describe('ATS WebSocket server (/api/ats/ws)', () => {
    before(async () => {
        process.env.JWT_PUBLIC_KEY = publicKey.toString('base64');
        httpServer = createServer();
        initWebSocket(httpServer);

        await new Promise<void>(resolve => {
            httpServer.listen(0, '127.0.0.1', () => resolve());
        });
        const { port } = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${port}`;
    });

    afterEach(() => {
        while (activeClients.length > 0) {
            activeClients.pop()?.disconnect();
        }
    });

    after(async () => {
        await closeWebSocket();
        if (httpServer.listening) {
            await new Promise<void>(resolve => httpServer.close(() => resolve()));
        }
    });

    it('rejects connections with missing, invalid, expired, or malformed tokens', async () => {
        const invalidCases = [
            {},
            { token: 'not-a-jwt' },
            { token: signToken({ sub: APPLICANT_A_UUID, role: 'ROLE_APPLICANT' }, {}, OTHER_RSA.privateKey) },
            { token: signToken({ sub: APPLICANT_A_UUID, role: 'ROLE_APPLICANT' }, { expiresIn: '-1s' }) },
            { token: signToken({ role: 'ROLE_APPLICANT' }) },
            { token: signToken({ sub: APPLICANT_A_UUID, role: 'ROLE_UNKNOWN' }) },
        ];

        for (const authCase of invalidCases) {
            await assert.rejects(
                () => connectClient(authCase),
                (err: Error) => err.message === 'UNAUTHORIZED',
            );
        }
    });

    it('accepts valid RS256 tokens via auth payload and Authorization Bearer header', async () => {
        const viaAuth = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        assert.equal(viaAuth.connected, true);

        const viaHeader = await connectClient({
            extraHeaders: { Authorization: `Bearer ${userToken(HR_UUID, 'ROLE_HR')}` },
        });
        assert.equal(viaHeader.connected, true);
    });

    it('delivers personal notifications only to the recipient user room (case-insensitive UUID)', async () => {
        const applicantA = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const applicantB = await connectClient({ token: userToken(APPLICANT_B_UUID, 'ROLE_APPLICANT') });

        const receivedByA = waitForEvent(applicantA, 'notification:new');
        const noneForB = expectNoEvent(applicantB, 'notification:new');

        emitNotification({
            id: 10,
            userId: APPLICANT_A_UUID.toUpperCase(),
            applicationId: 99,
            type: 'STATUS_CHANGED',
            title: 'Interview Scheduled',
            message: 'Your application moved to Interview.',
            isRead: false,
            createdAt: new Date().toISOString(),
        });

        const payload = await receivedByA;
        await noneForB;
        assert.equal(payload.id, 10);
        assert.equal(payload.type, 'STATUS_CHANGED');
    });

    it('enforces RBAC and input validation on job room subscriptions', async () => {
        const hr = await connectClient({ token: userToken(HR_UUID, 'ROLE_HR') });
        const admin = await connectClient({ token: userToken(ADMIN_UUID, 'ROLE_ADMIN') });
        const applicant = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });

        assert.deepEqual(await emitRoomAction(hr, 'job:subscribe', 42), { ok: true, room: 'job:42' });
        assert.deepEqual(await emitRoomAction(admin, 'job:subscribe', 42), { ok: true, room: 'job:42' });
        assert.deepEqual(await emitRoomAction(hr, 'job:unsubscribe', 42), { ok: true, room: 'job:42' });

        const forbidden = await emitRoomAction(applicant, 'job:subscribe', 42);
        assert.equal(forbidden.ok, false);
        assert.equal(forbidden.error, 'FORBIDDEN');

        const invalid = await emitRoomAction(hr, 'job:subscribe', -5);
        assert.equal(invalid.ok, false);
        assert.equal(invalid.error, 'VALIDATION_FAILED');
    });

    it('routes job, Kanban move, and AI events privately without duplicate delivery', async () => {
        const hr = await connectClient({ token: userToken(HR_UUID, 'ROLE_HR') });
        const applicantA = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const applicantB = await connectClient({ token: userToken(APPLICANT_B_UUID, 'ROLE_APPLICANT') });

        await emitRoomAction(hr, 'job:subscribe', 42);

        // 1. DRAFT jobs must only go to HR/Admin staff, not applicants.
        const hrDraft = waitForEvent(hr, 'job:created');
        const noDraftForA = expectNoEvent(applicantA, 'job:created');
        emitJobEvent('job:created', {
            jobId: 42,
            title: 'Backend Engineer',
            status: 'DRAFT',
            createdBy: HR_UUID,
            updatedAt: new Date().toISOString(),
        });
        assert.equal((await hrDraft).status, 'DRAFT');
        await noDraftForA;

        // 2. OPEN jobs broadcast to everyone.
        const hrOpen = waitForEvent(hr, 'job:updated');
        const applicantOpen = waitForEvent(applicantA, 'job:updated');
        emitJobEvent('job:updated', {
            jobId: 42,
            title: 'Backend Engineer',
            status: 'OPEN',
            createdBy: HR_UUID,
            updatedAt: new Date().toISOString(),
        });
        assert.equal((await hrOpen).status, 'OPEN');
        assert.equal((await applicantOpen).status, 'OPEN');

        // 3. Applicants must receive an OPEN job's transition out of public visibility.
        const hrClosed = waitForEvent(hr, 'job:updated');
        const applicantClosed = waitForEvent(applicantA, 'job:updated');
        emitJobEvent('job:updated', {
            jobId: 42,
            title: 'Backend Engineer',
            status: 'CLOSED',
            createdBy: HR_UUID,
            updatedAt: new Date().toISOString(),
        }, true);
        assert.equal((await hrClosed).status, 'CLOSED');
        assert.equal((await applicantClosed).status, 'CLOSED');

        // Non-public jobs must remain staff-only when they were never OPEN.
        const hrPrivateUpdate = waitForEvent(hr, 'job:updated');
        const noPrivateUpdateForA = expectNoEvent(applicantA, 'job:updated');
        emitJobEvent('job:updated', {
            jobId: 43,
            title: 'Private Draft',
            status: 'CLOSED',
            createdBy: HR_UUID,
            updatedAt: new Date().toISOString(),
        });
        assert.equal((await hrPrivateUpdate).status, 'CLOSED');
        await noPrivateUpdateForA;

        // 4. Kanban moves reach HR (subscribed to both role:hr and job:42) ONCE, plus target applicant.
        const hrMovedEvents: unknown[] = [];
        hr.on('application:moved', payload => hrMovedEvents.push(payload));
        const applicantAMoved = waitForEvent(applicantA, 'application:moved');
        const noMoveForB = expectNoEvent(applicantB, 'application:moved');

        emitApplicationMoved({
            applicationId: 7,
            jobId: 42,
            userId: APPLICANT_A_UUID,
            fromStatusId: 1,
            toStatusId: 3,
            toStatusName: 'Interview',
            version: 2,
            changedBy: HR_UUID,
            changedAt: new Date().toISOString(),
        });

        assert.equal((await applicantAMoved).version, 2);
        await noMoveForB;
        assert.equal(hrMovedEvents.length, 1);

        // 5. AI analysis events stay restricted to HR/Admin.
        const hrAiReady = waitForEvent(hr, 'ai:analysis_ready');
        const noAiForA = expectNoEvent(applicantA, 'ai:analysis_ready');
        emitAiAnalysisEvent('ai:analysis_ready', {
            applicationId: 7,
            jobId: 42,
            analysisId: 55,
            status: 'COMPLETED',
            matchScore: 91.5,
            recommendation: 'STRONG_MATCH',
            summary: 'Strong backend and TypeScript match.',
            timestamp: new Date().toISOString(),
        });
        assert.equal((await hrAiReady).matchScore, 91.5);
        await noAiForA;
    });
    
    it('syncs notification:deleted across multiple tabs for the same user only', async () => {
        const userATab1 = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const userATab2 = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const userB = await connectClient({ token: userToken(APPLICANT_B_UUID, 'ROLE_APPLICANT') });

        const tab1Promise = waitForEvent(userATab1, 'notification:deleted');
        const tab2Promise = waitForEvent(userATab2, 'notification:deleted');
        const noneForB = expectNoEvent(userB, 'notification:deleted');

        const payload: NotificationDeletedPayload = {
            notificationId: 42,
            deletedAt: new Date().toISOString(),
        };

        emitNotificationDeleted(APPLICANT_A_UUID, payload);

        const [recv1, recv2] = await Promise.all([tab1Promise, tab2Promise]);
        await noneForB;
        assert.deepEqual(recv1, payload);
        assert.deepEqual(recv2, payload);
    });

    it('disconnects all active sockets for a deleted user without affecting other users (idempotent)', async () => {
        const userATab1 = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const userATab2 = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const userB = await connectClient({ token: userToken(APPLICANT_B_UUID, 'ROLE_APPLICANT') });

        const tab1Disconnect = waitForDisconnect(userATab1);
        const tab2Disconnect = waitForDisconnect(userATab2);

        disconnectUserSockets(APPLICANT_A_UUID.toUpperCase());

        const [reason1, reason2] = await Promise.all([tab1Disconnect, tab2Disconnect]);
        assert.equal(reason1, 'io server disconnect');
        assert.equal(reason2, 'io server disconnect');
        assert.equal(userATab1.connected, false);
        assert.equal(userATab2.connected, false);
        assert.equal(userB.connected, true);

        // Idempotent when called again for an already-disconnected user or empty string.
        assert.doesNotThrow(() => disconnectUserSockets(APPLICANT_A_UUID));
        assert.doesNotThrow(() => disconnectUserSockets('   '));
        assert.equal(userB.connected, true);

        const notifForB = waitForEvent(userB, 'notification:new');
        emitNotification({
            id: 77,
            userId: APPLICANT_B_UUID,
            applicationId: null,
            type: 'STATUS_CHANGED',
            title: 'Still connected',
            message: null,
            isRead: false,
            createdAt: new Date().toISOString(),
        });
        assert.equal((await notifForB).id, 77);
    });

    it('cleans up deleted user sockets and notifies HR Kanban rooms of removed applications once', async () => {
        const hr = await connectClient({ token: userToken(HR_UUID, 'ROLE_HR') });
        const admin = await connectClient({ token: userToken(ADMIN_UUID, 'ROLE_ADMIN') });
        const deletedApplicant = await connectClient({ token: userToken(APPLICANT_A_UUID, 'ROLE_APPLICANT') });
        const otherApplicant = await connectClient({ token: userToken(APPLICANT_B_UUID, 'ROLE_APPLICANT') });

        await emitRoomAction(hr, 'job:subscribe', 42);

        const hrDeletedEvents: ApplicationDeletedPayload[] = [];
        const adminDeletedEvents: ApplicationDeletedPayload[] = [];
        hr.on('application:deleted', payload => hrDeletedEvents.push(payload));
        admin.on('application:deleted', payload => adminDeletedEvents.push(payload));

        const applicantDisconnected = waitForDisconnect(deletedApplicant);
        const noneForOtherApplicant = expectNoEvent(otherApplicant, 'application:deleted');

        const deletedAt = new Date().toISOString();
        cleanupDeletedUserSockets(
            APPLICANT_A_UUID.toUpperCase(),
            [
                { id: 101, jobId: 42 },
                { id: 102, jobId: 99 },
            ],
            deletedAt,
        );

        assert.equal(await applicantDisconnected, 'io server disconnect');
        await noneForOtherApplicant;

        const expected: ApplicationDeletedPayload[] = [
            { applicationId: 101, jobId: 42, userId: APPLICANT_A_UUID, deletedAt },
            { applicationId: 102, jobId: 99, userId: APPLICANT_A_UUID, deletedAt },
        ];
        assert.deepEqual(hrDeletedEvents, expected);
        assert.deepEqual(adminDeletedEvents, expected);
        assert.equal(otherApplicant.connected, true);

        // Deleting an HR user disconnects their socket and leaves remaining staff unaffected.
        const hrDisconnected = waitForDisconnect(hr);
        const noExtraDeletedForAdmin = expectNoEvent(admin, 'application:deleted');
        cleanupDeletedUserSockets(HR_UUID);
        assert.equal(await hrDisconnected, 'io server disconnect');
        await noExtraDeletedForAdmin;
        assert.equal(admin.connected, true);
    });
});
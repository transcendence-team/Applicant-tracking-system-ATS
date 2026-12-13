import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { applicationsRouter, resumesRouter } from '../src/applications.js';
import { avatarsRouter } from '../src/avatars.js';
import { analyticsRouter } from '../src/analytics.js';
import { jobsRouter } from '../src/jobs.js';
import type { UserRole } from '../src/middleware/verifyToken.js';
import { notificationsRouter } from '../src/notifications.js';
import { prisma } from '../src/prisma.js';
import { closeWebSocket, initWebSocket } from '../src/websocket/index.js';
import type { ClientToServerEvents, ServerToClientEvents } from '../src/websocket/types.js';

type TypedClient = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

interface EventCollector<T> {
    events: T[];
    waitFor(predicate?: (payload: T) => boolean, timeoutMs?: number): Promise<T>;
}

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const hrUserId = randomUUID();
const otherHrUserId = randomUUID();
const adminUserId = randomUUID();
const applicantAId = randomUUID();
const applicantBId = randomUUID();

let apiServer: HttpServer;
let workerServer: HttpServer;
let baseUrl: string;
let uploadDir: string;
let workerMode: 'succeed' | 'fail' = 'succeed';
const activeClients: TypedClient[] = [];
const createdJobIds: number[] = [];
const createdResumeIds: number[] = [];

/** Signs an RS256 test JWT for the given user UUID and role. */
function tokenFor(sub: string, role: UserRole): string {
    return jwt.sign({ sub, email: `${role.toLowerCase()}@example.com`, role }, privateKey, {
        algorithm: 'RS256',
        expiresIn: '1h',
    });
}

/** Issues an HTTP request against the ephemeral test Express server. */
async function api(path: string, options: RequestInit & { token?: string } = {}) {
    const headers = new Headers(options.headers);
    if (options.token) headers.set('authorization', `Bearer ${options.token}`);
    if (typeof options.body === 'string' && !headers.has('content-type')) {
        headers.set('content-type', 'application/json');
    }
    return fetch(`${baseUrl}${path}`, { ...options, headers });
}

/** Builds a multipart FormData payload containing a minimal valid PDF. */
function pdfForm(filename: string, contents = 'Resume test content'): FormData {
    const body = `%PDF-1.4\n1 0 obj\n(${contents})\nendobj\n%%EOF\n`;
    const form = new FormData();
    form.set('file', new Blob([body], { type: 'application/pdf' }), filename);
    return form;
}

/** Starts an HTTP server on an ephemeral loopback port and returns its base URL. */
function listen(server: HttpServer): Promise<string> {
    return new Promise((resolve, reject) => {
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as AddressInfo;
            resolve(`http://127.0.0.1:${port}`);
        });
        server.once('error', reject);
    });
}

/** Gracefully closes an HTTP server if it is currently listening. */
function closeServer(server: HttpServer): Promise<void> {
    if (!server.listening) return Promise.resolve();
    return new Promise((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
    });
}

/** Connects an authenticated Socket.io client to the ATS WebSocket endpoint. */
function connectSocket(sub: string, role: UserRole): Promise<TypedClient> {
    return new Promise((resolve, reject) => {
        const client: TypedClient = createClient(baseUrl, {
            path: '/api/ats/ws',
            transports: ['websocket'],
            reconnection: false,
            auth: { token: tokenFor(sub, role) },
        });
        activeClients.push(client);
        client.once('connect', () => resolve(client));
        client.once('connect_error', reject);
    });
}

/** Records incoming Socket.io events for a given channel so assertions never race. */
function collectEvents<E extends keyof ServerToClientEvents>(
    client: TypedClient,
    event: E,
): EventCollector<Parameters<ServerToClientEvents[E]>[0]> {
    type Payload = Parameters<ServerToClientEvents[E]>[0];
    const events: Payload[] = [];
    const waiters: Array<{
        predicate: (payload: Payload) => boolean;
        resolve: (payload: Payload) => void;
    }> = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client.on(event as any, (payload: Payload) => {
        events.push(payload);
        for (let i = waiters.length - 1; i >= 0; i--) {
            if (waiters[i].predicate(payload)) {
                const waiter = waiters.splice(i, 1)[0];
                waiter.resolve(payload);
            }
        }
    });

    return {
        events,
        waitFor(predicate = () => true, timeoutMs = 3000): Promise<Payload> {
            const existing = events.find(predicate);
            if (existing !== undefined) return Promise.resolve(existing);

            return new Promise((resolve, reject) => {
                const entry = {
                    predicate,
                    resolve: (payload: Payload) => {
                        clearTimeout(timer);
                        resolve(payload);
                    },
                };
                const timer = setTimeout(() => {
                    const index = waiters.indexOf(entry);
                    if (index !== -1) waiters.splice(index, 1);
                    reject(new Error(`Timed out waiting for "${String(event)}"`));
                }, timeoutMs);
                waiters.push(entry);
            });
        },
    };
}

before(async () => {
    process.env.JWT_PUBLIC_KEY = publicKey.toString('base64');
    uploadDir = await mkdtemp(join(tmpdir(), 'ats-ci-workflows-'));
    process.env.RESUME_UPLOAD_DIR = uploadDir;

    const workerApp = express();
    workerApp.use(express.json());
    workerApp.post('/parse', (req, res) => {
        if (workerMode === 'fail') {
            res.status(500).json({ error: 'WORKER_ERROR' });
            return;
        }
        const requiredSkills: unknown[] = Array.isArray(req.body?.required_skills)
            ? req.body.required_skills
            : [];
        const skills = requiredSkills
            .filter((name): name is string => typeof name === 'string')
            .map(skillName => ({ skill_name: skillName, match_type: 'EXACT' }));

        res.json({
            status: 'COMPLETED',
            application_id: req.body.application_id,
            resume_id: req.body.resume_id,
            extracted_text: 'Senior TypeScript and Node.js backend engineer.',
            evaluation: {
                summary: 'Strong backend fit across required skills.',
                match_score: 92,
                recommendation: 'STRONG_MATCH',
                skills,
            },
        });
    });
    workerServer = createServer(workerApp);
    process.env.AI_WORKER_URL = await listen(workerServer);

    const app = express();
    app.use(express.json());
    app.use('/api/ats/jobs', jobsRouter);
    app.use('/api/ats/analytics', analyticsRouter);
    app.use('/api/ats/resumes', resumesRouter);
    app.use('/api/ats/avatars', avatarsRouter);
    app.use('/api/ats/applications', applicationsRouter);
    app.use('/api/ats/notifications', notificationsRouter);
    const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
        console.error('Test server unhandled error:', err);
        res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' });
    };
    app.use(errorHandler);

    apiServer = createServer(app);
    initWebSocket(apiServer);
    baseUrl = await listen(apiServer);
});

after(async () => {
    while (activeClients.length > 0) {
        activeClients.pop()?.disconnect();
    }
    await closeWebSocket();
    await closeServer(apiServer);
    await closeServer(workerServer);

    if (createdJobIds.length > 0) {
        await prisma.job.deleteMany({ where: { id: { in: createdJobIds } } });
    }
    if (createdResumeIds.length > 0) {
        await prisma.resume.deleteMany({ where: { id: { in: createdResumeIds } } });
    }
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
    await prisma.$disconnect();
});

describe('ATS service API, RBAC, notifications, and live WebSocket integration', () => {
    let openJobId: number;
    let draftJobId: number;
    let resumeAId: number;
    let resumeBId: number;
    let applicationAId: number;
    let applicationBId: number;

    it('enforces job RBAC, validation, visibility, deletion conflict, and live job broadcasts', async () => {
        const hrSocket = await connectSocket(hrUserId, 'ROLE_HR');
        const applicantSocket = await connectSocket(applicantAId, 'ROLE_APPLICANT');

        const hrJobsCreated = collectEvents(hrSocket, 'job:created');
        const applicantJobsCreated = collectEvents(applicantSocket, 'job:created');
        const hrJobsDeleted = collectEvents(hrSocket, 'job:deleted');
        const hrNotifications = collectEvents(hrSocket, 'notification:new');

        // Applicant cannot create jobs; invalid salary bounds are rejected
        const forbiddenCreate = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ title: 'Unauthorized Job' }),
        });
        assert.equal(forbiddenCreate.status, 403);
        assert.equal((await forbiddenCreate.json()).error, 'FORBIDDEN');

        const badSalary = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ title: 'Bad Salary', workArrangement: 'ON_SITE', salaryMin: 100, salaryMax: 50 }),
        });
        assert.equal(badSalary.status, 400);
        assert.equal((await badSalary.json()).error, 'VALIDATION_FAILED');

        // Create an OPEN job (broadcasts to both staff and applicants) and link seeded TypeScript skill
        for (const workArrangement of [undefined, null, 'REMOTE']) {
            const invalidArrangement = await api('/api/ats/jobs', {
                method: 'POST',
                token: tokenFor(hrUserId, 'ROLE_HR'),
                body: JSON.stringify({ title: 'Invalid arrangement', workArrangement }),
            });
            assert.equal(invalidArrangement.status, 400);
        }

        const openTitle = `Open Backend Role ${randomUUID().slice(0, 8)}`;
        const openCreate = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({
                title: openTitle,
                workArrangement: 'HYBRID',
                status: 'OPEN',
                employmentType: 'FULL_TIME',
                salaryMin: 1000,
                salaryMax: 2000,
                location: openTitle,
                description: 'Build reliable ATS services',
            }),
        });
        assert.equal(openCreate.status, 201);
        const openJob = await openCreate.json();
        assert.equal(openJob.workArrangement, 'HYBRID');
        openJobId = openJob.id;
        createdJobIds.push(openJobId);

        const tsSkill = await prisma.skill.findUniqueOrThrow({ where: { name: 'TypeScript' } });
        const addSkill = await api(`/api/ats/jobs/${openJobId}/skills`, {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ skillId: tsSkill.id, isRequired: true }),
        });
        assert.equal(addSkill.status, 201);
        assert.equal((await addSkill.json()).skillId, tsSkill.id);
        assert.equal(await prisma.auditLog.count({
            where: { userId: hrUserId, entityType: 'job', entityId: openJobId, action: 'JOB_SKILL_ADDED' },
        }), 1);

        await hrJobsCreated.waitFor(e => e.jobId === openJobId && e.status === 'OPEN');
        await applicantJobsCreated.waitFor(e => e.jobId === openJobId && e.status === 'OPEN');

        // Create a DRAFT job (broadcasts only to staff, never applicants)
        const draftTitle = `Draft Role ${randomUUID().slice(0, 8)}`;
        const draftCreate = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ title: draftTitle, workArrangement: 'ON_SITE', status: 'DRAFT' }),
        });
        assert.equal(draftCreate.status, 201);
        draftJobId = (await draftCreate.json()).id;
        createdJobIds.push(draftJobId);

        await hrJobsCreated.waitFor(e => e.jobId === draftJobId && e.status === 'DRAFT');

        // Public list hides DRAFT job; HR list sees both OPEN and DRAFT
        const publicList = await (await api('/api/ats/jobs?limit=100')).json();
        assert.ok(publicList.items.some((j: { id: number }) => j.id === openJobId));
        assert.equal(publicList.items.some((j: { id: number }) => j.id === draftJobId), false);
        assert.equal((await api(`/api/ats/jobs/${draftJobId}`, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).status, 404);

        const hrList = await (await api('/api/ats/jobs?limit=100', { token: tokenFor(hrUserId, 'ROLE_HR') })).json();
        assert.ok(hrList.items.some((j: { id: number }) => j.id === draftJobId));

        const filters = new URLSearchParams({
            skillId: String(tsSkill.id),
            location: openTitle.toLowerCase(),
            q: 'open backend',
            skill: 'typescript',
            salaryMin: '1000',
            salaryMax: '2000',
            sortBy: 'salaryMin',
            order: 'asc',
            employmentType: 'FULL_TIME',
            status: 'OPEN',
            dateFrom: openJob.createdAt,
            dateTo: openJob.createdAt,
        });
        const filtered = await api(`/api/ats/jobs?${filters}`);
        assert.equal(filtered.status, 200);
        const result = await filtered.json();
        assert.deepEqual(result.items.map((job: { id: number }) => job.id), [openJobId]);
        assert.equal(result.total, 1);
        assert.equal(result.totalPages, 1);

        // Non-creator HR cannot modify job, whereas ADMIN can
        const otherHrPatch = await api(`/api/ats/jobs/${draftJobId}`, {
            method: 'PATCH',
            token: tokenFor(otherHrUserId, 'ROLE_HR'),
            body: JSON.stringify({ location: 'Remote' }),
        });
        assert.equal(otherHrPatch.status, 403);

        const adminPatch = await api(`/api/ats/jobs/${draftJobId}`, {
            method: 'PATCH',
            token: tokenFor(adminUserId, 'ROLE_ADMIN'),
            body: JSON.stringify({ location: 'Paris', workArrangement: 'HYBRID' }),
        });
        assert.equal(adminPatch.status, 200);
        const updatedDraft = await adminPatch.json();
        assert.equal(updatedDraft.location, 'Paris');
        assert.equal(updatedDraft.workArrangement, 'HYBRID');

        // Delete a temporary unused DRAFT job and verify 204 + job:deleted broadcast
        const tempCreate = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ title: `Temp ${randomUUID().slice(0, 8)}`, workArrangement: 'ON_SITE', status: 'DRAFT' }),
        });
        const tempJobId = (await tempCreate.json()).id;
        createdJobIds.push(tempJobId);

        const deleted = await api(`/api/ats/jobs/${tempJobId}`, {
            method: 'DELETE',
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(deleted.status, 204);
        await hrJobsDeleted.waitFor(e => e.jobId === tempJobId);
        await hrNotifications.waitFor(n => n.type === 'JOB_CREATED' && n.message === openTitle);
        await hrNotifications.waitFor(n => n.type === 'JOB_DELETED' && n.message?.startsWith('Temp ') === true);
        assert.equal(await prisma.notification.count({ where: { userId: adminUserId, type: 'JOB_UPDATED', message: draftTitle } }), 1);

        assert.equal(
            applicantJobsCreated.events.some(e => e.jobId === draftJobId),
            false,
            'Applicants must not receive DRAFT job broadcasts',
        );
    });

    it('enforces resume upload validation, per-user listing, and download RBAC', async () => {
        const hrUpload = await api('/api/ats/resumes', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: pdfForm('hr.pdf'),
        });
        assert.equal(hrUpload.status, 403);

        const badMime = new FormData();
        badMime.set('file', new Blob(['plain text'], { type: 'text/plain' }), 'notes.txt');
        const mimeRes = await api('/api/ats/resumes', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: badMime,
        });
        assert.equal(mimeRes.status, 415);
        assert.equal((await mimeRes.json()).error, 'PDF_REQUIRED');

        const badHeader = new FormData();
        badHeader.set('file', new Blob(['NOT-A-PDF'], { type: 'application/pdf' }), 'fake.pdf');
        const headerRes = await api('/api/ats/resumes', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: badHeader,
        });
        assert.equal(headerRes.status, 400);
        assert.equal((await headerRes.json()).error, 'INVALID_PDF');

        const uploadA = await api('/api/ats/resumes', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: pdfForm('alice-cv.pdf', 'Alice Resume'),
        });
        assert.equal(uploadA.status, 201);
        resumeAId = (await uploadA.json()).resume.id;
        createdResumeIds.push(resumeAId);

        const uploadB = await api('/api/ats/resumes', {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: pdfForm('bob-cv.pdf', 'Bob Resume'),
        });
        assert.equal(uploadB.status, 201);
        resumeBId = (await uploadB.json()).resume.id;
        createdResumeIds.push(resumeBId);

        // Resume listing is isolated to caller
        const listA = await (await api('/api/ats/resumes', { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).json();
        assert.deepEqual(listA.items.map((r: { id: number }) => r.id), [resumeAId]);

        // Cross-applicant download denied; owner + HR allowed
        const crossDownload = await api(`/api/ats/resumes/${resumeAId}/download`, {
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
        });
        assert.equal(crossDownload.status, 404);
        assert.equal((await crossDownload.json()).error, 'RESUME_NOT_FOUND');

        const ownerDownload = await api(`/api/ats/resumes/${resumeAId}/download?download=1`, {
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(ownerDownload.status, 200);
        assert.equal(ownerDownload.headers.get('content-type'), 'application/pdf');
        assert.match(ownerDownload.headers.get('content-disposition') ?? '', /^attachment; filename="alice-cv\.pdf"/);
        assert.match(await ownerDownload.text(), /Alice Resume/);

        const hrDownload = await api(`/api/ats/resumes/${resumeAId}/download`, {
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(hrDownload.status, 200);
        assert.match(hrDownload.headers.get('content-disposition') ?? '', /^inline;/);
    });

    it('manages private avatars, deletes stored resumes, and syncs notification deletion', async () => {
        const fileOwnerId = randomUUID();
        const owner = tokenFor(fileOwnerId, 'ROLE_APPLICANT');
        const other = tokenFor(applicantBId, 'ROLE_APPLICANT');
        const socket = await connectSocket(fileOwnerId, 'ROLE_APPLICANT');
        const events = collectEvents(socket, 'notification:new');
        const deleted = collectEvents(socket, 'notification:deleted');
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P8z8BQDwAFgQIApSxtxAAAAABJRU5ErkJggg==', 'base64');
        const makeAvatar = (bytes: Uint8Array<ArrayBuffer> | string) => {
            const body = new FormData();
            body.set('file', new Blob([bytes], { type: 'image/png' }), 'avatar.png');
            return body;
        };
        assert.equal((await api('/api/ats/avatars', { method: 'POST', token: owner, body: makeAvatar('fake') })).status, 415);
        assert.equal((await api('/api/ats/avatars', { method: 'POST', token: owner, body: makeAvatar(new Uint8Array(png)) })).status, 201);
        assert.equal((await api('/api/ats/avatars', { method: 'POST', token: owner, body: makeAvatar(new Uint8Array(png)) })).status, 200);
        const avatar = await api('/api/ats/avatars', { token: owner });
        assert.equal(avatar.headers.get('content-type'), 'image/png');
        assert.deepEqual(Buffer.from(await avatar.arrayBuffer()), png);
        assert.equal((await api('/api/ats/avatars', { token: other })).status, 404);
        assert.equal((await api('/api/ats/avatars', { method: 'DELETE', token: owner })).status, 204);

        const upload = await api('/api/ats/resumes', { method: 'POST', token: owner, body: pdfForm('delete-me.pdf') });
        assert.equal(upload.status, 201);
        const { resume } = await upload.json();
        createdResumeIds.push(resume.id);
        const stored = await prisma.resume.findUniqueOrThrow({ where: { id: resume.id } });
        const path = `/api/ats/resumes/${resume.id}`;
        assert.equal((await api(path, { method: 'DELETE', token: other })).status, 404);
        assert.equal((await api(path, { method: 'DELETE', token: owner })).status, 204);
        assert.equal((await api(path, { method: 'DELETE', token: owner })).status, 204);
        await assert.rejects(access(join(uploadDir, stored.storagePath)), { code: 'ENOENT' });
        assert.equal((await api(`${path}/download`, { token: owner })).status, 404);
        const list = await (await api('/api/ats/resumes', { token: owner })).json();
        assert.ok(!list.items.some((item: { id: number }) => item.id === resume.id));
        const notification = await events.waitFor(event => event.type === 'RESUME_DELETED');
        assert.equal(await prisma.auditLog.count({ where: { entityId: resume.id, action: 'RESUME_DELETED' } }), 1);
        const notificationPath = `/api/ats/notifications/${notification.id}`;
        assert.equal((await api(notificationPath, { method: 'DELETE', token: other })).status, 404);
        assert.equal((await api(notificationPath, { method: 'DELETE', token: owner })).status, 204);
        await deleted.waitFor(event => event.notificationId === notification.id);
        assert.equal(await prisma.notification.findUnique({ where: { id: notification.id } }), null);
        socket.disconnect();
    });

    it('streams application, AI SkillMatch, reanalyze failure, and notification sync end-to-end', async () => {
        const hrSocket = await connectSocket(hrUserId, 'ROLE_HR');
        const applicantASocket = await connectSocket(applicantAId, 'ROLE_APPLICANT');

        const hrAppCreated = collectEvents(hrSocket, 'application:created');
        const appAAppCreated = collectEvents(applicantASocket, 'application:created');
        const hrAiStarted = collectEvents(hrSocket, 'ai:analysis_started');
        const hrAiReady = collectEvents(hrSocket, 'ai:analysis_ready');
        const hrAiFailed = collectEvents(hrSocket, 'ai:analysis_failed');
        const appAAiReady = collectEvents(applicantASocket, 'ai:analysis_ready');
        const hrNotifications = collectEvents(hrSocket, 'notification:new');
        const appANotifications = collectEvents(applicantASocket, 'notification:new');
        const appANotificationRead = collectEvents(applicantASocket, 'notification:read');
        const appAMoved = collectEvents(applicantASocket, 'application:moved');

        // Reject applying to DRAFT job and using another applicant's resume
        const applyDraft = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: draftJobId, resumeId: resumeAId }),
        });
        assert.equal(applyDraft.status, 404);
        assert.equal((await applyDraft.json()).error, 'JOB_NOT_FOUND');

        const stolenResume = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: openJobId, resumeId: resumeBId }),
        });
        assert.equal(stolenResume.status, 404);
        assert.equal((await stolenResume.json()).error, 'RESUME_NOT_FOUND');

        // Expired OPEN job blocks submissions with 409 JOB_DEADLINE_PASSED
        const expiredCreate = await api('/api/ats/jobs', {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({
                title: `Expired ${randomUUID().slice(0, 8)}`,
                workArrangement: 'ON_SITE',
                status: 'OPEN',
                deadline: '2020-01-01T00:00:00Z',
            }),
        });
        const expiredJobId = (await expiredCreate.json()).id;
        createdJobIds.push(expiredJobId);

        const expiredApply = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: expiredJobId, resumeId: resumeAId }),
        });
        assert.equal(expiredApply.status, 409);
        assert.equal((await expiredApply.json()).error, 'JOB_DEADLINE_PASSED');

        // Valid application submission + background AI parsing with SkillMatch
        workerMode = 'succeed';
        const submitA = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: openJobId, resumeId: resumeAId, coverLetter: 'Excited to apply' }),
        });
        assert.equal(submitA.status, 201);
        const submitted = await submitA.json();
        applicationAId = submitted.id;
        const job = await prisma.job.findUniqueOrThrow({ where: { id: openJobId }, include: { skills: true } });
        const filters = new URLSearchParams({
            skillId: String(job.skills[0].skillId),
            location: job.title.toLowerCase(),
            employmentType: 'FULL_TIME',
            status: 'Applied',
            dateFrom: submitted.appliedAt,
            dateTo: submitted.appliedAt,
        });
        const filtered = await api(`/api/ats/applications?${filters}`, {
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(filtered.status, 200);
        const result = await filtered.json();
        assert.deepEqual(result.items.map((application: { id: number }) => application.id), [applicationAId]);
        assert.equal(result.total, 1);

        const analyticsPath = `/api/ats/analytics?jobId=${openJobId}`;
        const analyticsResponse = await api(analyticsPath, { token: tokenFor(hrUserId, 'ROLE_HR') });
        assert.equal(analyticsResponse.status, 200);
        const analytics = await analyticsResponse.json();
        assert.equal(analytics.totalApplications, 1);
        assert.ok(analytics.pipeline.some((stage: { name: string; count: number }) => stage.name === 'Applied' && stage.count === 1));
        assert.ok(analytics.activity.some((event: { eventType: string; count: number }) =>
            event.eventType === 'APPLICATION_CREATED' && event.count === 1));
        assert.equal((await api(analyticsPath, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).status, 403);

        // Deleting a job that now has applications must conflict with 409
        const conflictDelete = await api(`/api/ats/jobs/${openJobId}`, {
            method: 'DELETE',
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(conflictDelete.status, 409);

        // Duplicate application for same (jobId, userId) returns 409 ALREADY_APPLIED
        const duplicateApply = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: openJobId, resumeId: resumeAId }),
        });
        assert.equal(duplicateApply.status, 409);
        assert.equal((await duplicateApply.json()).error, 'ALREADY_APPLIED');

        await hrAppCreated.waitFor(e => e.applicationId === applicationAId);
        await appAAppCreated.waitFor(e => e.applicationId === applicationAId);
        await hrAiStarted.waitFor(e => e.applicationId === applicationAId);
        const readyPayload = await hrAiReady.waitFor(e => e.applicationId === applicationAId);
        assert.equal(readyPayload.matchScore, 92);
        assert.equal(readyPayload.skillMatches?.[0]?.skillName, 'TypeScript');
        assert.equal(readyPayload.skillMatches?.[0]?.matchType, 'EXACT');
        await hrNotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'NEW_APPLICANT');
        await hrNotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'AI_ANALYSIS_READY');
        await appANotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'APPLICATION_RECEIVED');
        const staff = tokenFor(hrUserId, 'ROLE_HR');
        const matchedPath = `/api/ats/applications?jobId=${openJobId}&q=excited&recommendation=STRONG_MATCH&sortBy=appliedAt&order=asc`;
        const matched = await api(matchedPath, { token: staff });
        assert.equal(matched.status, 200);
        assert.deepEqual((await matched.json()).items.map((item: { id: number }) => item.id), [applicationAId]);
        assert.equal((await api(matchedPath, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).status, 403);
        const metrics = await (await api(`/api/ats/analytics?jobId=${openJobId}&days=7`, { token: staff })).json();
        assert.equal(metrics.applicationsByDay.length, 7);
        assert.equal(metrics.applicationsByDay.at(-1).count, 1);
        assert.equal(metrics.evaluation.averageMatchScore, 92);
        assert.ok(metrics.recentActivity.some((event: { eventType: string }) => event.eventType === 'APPLICATION_CREATED'));

        // ApplicantB also applies for withdrawal & isolation checks
        const submitB = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: openJobId, resumeId: resumeBId }),
        });
        assert.equal(submitB.status, 201);
        applicationBId = (await submitB.json()).id;
        await hrAiReady.waitFor(e => e.applicationId === applicationBId);

        // Move applicationA to Interview with comment; verify history redaction vs staff view
        const statuses: Array<{ id: number; name: string }> = await prisma.applicationStatus.findMany();
        const interview = statuses.find(s => s.name === 'Interview');
        const withdrawn = statuses.find(s => s.name === 'Withdrawn');
        assert.ok(interview && withdrawn);

        const moveRes = await api(`/api/ats/applications/${applicationAId}/status`, {
            method: 'PATCH',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ statusId: interview.id, version: 1, comment: 'Strong backend signals' }),
        });
        assert.equal(moveRes.status, 200);
        await appAMoved.waitFor(e => e.applicationId === applicationAId && e.toStatusName === 'Interview');
        await appANotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'STATUS_CHANGED');

        // Cannot move into Withdrawn via PATCH /status or keep same status
        const moveToWithdrawn = await api(`/api/ats/applications/${applicationAId}/status`, {
            method: 'PATCH',
            token: tokenFor(hrUserId, 'ROLE_HR'),
            body: JSON.stringify({ statusId: withdrawn.id, version: 2 }),
        });
        assert.equal(moveToWithdrawn.status, 409);
        assert.equal((await moveToWithdrawn.json()).error, 'INVALID_STATUS_TRANSITION');

        // Detail & List RBAC: applicantA sees no aiAnalyses and no internal comment; cannot view applicantB
        assert.equal(
            (await api(`/api/ats/applications/${applicationBId}`, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).status,
            404,
        );

        const applicantList = await (
            await api(`/api/ats/applications?jobId=${openJobId}`, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })
        ).json();
        assert.equal(applicantList.total, 1);
        assert.equal(applicantList.items[0].aiAnalyses, undefined);

        const applicantDetail = await (
            await api(`/api/ats/applications/${applicationAId}`, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })
        ).json();
        assert.equal(applicantDetail.history.length, 2);
        assert.equal(applicantDetail.history[1].comment, undefined);
        assert.equal(applicantDetail.history[1].changedBy, undefined);

        const staffDetail = await (
            await api(`/api/ats/applications/${applicationAId}`, { token: tokenFor(hrUserId, 'ROLE_HR') })
        ).json();
        assert.equal(staffDetail.aiAnalyses[0].skillMatches[0].skill.name, 'TypeScript');
        assert.equal(staffDetail.history[1].comment, 'Strong backend signals');
        assert.equal(staffDetail.history[1].changedBy, hrUserId);

        // Reanalyze endpoint: applicant blocked, missing id 404, failed AI worker marks FAILED & emits to staff only
        assert.equal(
            (await api(`/api/ats/applications/${applicationAId}/reanalyze`, {
                method: 'POST',
                token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            })).status,
            403,
        );
        assert.equal(
            (await api('/api/ats/applications/999999/reanalyze', {
                method: 'POST',
                token: tokenFor(hrUserId, 'ROLE_HR'),
            })).status,
            404,
        );

        workerMode = 'fail';
        const reanalyzeRes = await api(`/api/ats/applications/${applicationAId}/reanalyze`, {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(reanalyzeRes.status, 202);
        const pendingAnalysis = await reanalyzeRes.json();
        assert.equal(pendingAnalysis.analysisStatus, 'PENDING');

        const failedPayload = await hrAiFailed.waitFor(e => e.analysisId === pendingAnalysis.id);
        assert.equal(failedPayload.status, 'FAILED');
        assert.equal(appAAiReady.events.length, 0, 'Applicants must never receive AI analysis events');

        // Notifications REST API: list, single mark-read + idempotency, ownership 404, read-all
        const listNotifsRes = await api('/api/ats/notifications?page=1&limit=10', {
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(listNotifsRes.status, 200);
        const listNotifs = await listNotifsRes.json();
        assert.equal(listNotifs.unreadCount, 3);
        const firstNotifId: number = listNotifs.items[0].id;

        const wrongOwnerRead = await api(`/api/ats/notifications/${firstNotifId}/read`, {
            method: 'PATCH',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
        });
        assert.equal(wrongOwnerRead.status, 404);

        const markOneRes = await api(`/api/ats/notifications/${firstNotifId}/read`, {
            method: 'PATCH',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(markOneRes.status, 200);
        assert.equal((await markOneRes.json()).isRead, true);
        await appANotificationRead.waitFor(e => !e.all && e.notificationId === firstNotifId);

        const markOneAgain = await api(`/api/ats/notifications/${firstNotifId}/read`, {
            method: 'PATCH',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(markOneAgain.status, 200);
        assert.equal(appANotificationRead.events.length, 1, 'Idempotent read must not emit duplicate events');

        const readAllRes = await api('/api/ats/notifications/read-all', {
            method: 'PATCH',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(readAllRes.status, 200);
        assert.equal((await readAllRes.json()).updatedCount, 2);
        await appANotificationRead.waitFor(e => e.all === true);

        const afterReadAll = await (
            await api('/api/ats/notifications', { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })
        ).json();
        assert.equal(afterReadAll.unreadCount, 0);

        // Withdraw applicationB, then verify terminal transition guard blocks second withdraw
        const withdrawRes = await api(`/api/ats/applications/${applicationBId}/withdraw`, {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ version: 1 }),
        });
        assert.equal(withdrawRes.status, 200);
        assert.equal((await withdrawRes.json()).status.name, 'Withdrawn');
        await hrNotifications.waitFor(n => n.applicationId === applicationBId && n.type === 'APPLICATION_WITHDRAWN');

        const withdrawTwice = await api(`/api/ats/applications/${applicationBId}/withdraw`, {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ version: 2 }),
        });
        assert.equal(withdrawTwice.status, 409);
        assert.equal((await withdrawTwice.json()).error, 'INVALID_STATUS_TRANSITION');

        const applicantBToken = tokenFor(applicantBId, 'ROLE_APPLICANT');
        const removed = await api(`/api/ats/resumes/${resumeBId}`, { method: 'DELETE', token: applicantBToken });
        assert.equal(removed.status, 204);
        const savedApplication = await prisma.application.findUniqueOrThrow({ where: { id: applicationBId } });
        assert.equal(savedApplication.resumeId, resumeBId);
        const retryAnalysis = await api(`/api/ats/applications/${applicationBId}/reanalyze`, {
            method: 'POST', token: staff,
        });
        assert.equal(retryAnalysis.status, 400);
        assert.equal((await retryAnalysis.json()).error, 'RESUME_MISSING');
    });
});

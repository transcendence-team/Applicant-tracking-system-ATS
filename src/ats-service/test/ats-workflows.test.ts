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
import sharp from 'sharp';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { avatarsRouter } from '../src/routes/avatars.js';
import { auditLogsRouter } from '../src/routes/auditLogs.js';
import { aiRouter } from '../src/routes/ai.js';
import { analyticsRouter, recentActivityRouter } from '../src/routes/analytics.js';
import { applicationsRouter } from '../src/routes/applications.js';
import { skillsRouter } from '../src/routes/skills.js';
import { jobsRouter } from '../src/routes/jobs.js';
import type { UserRole } from '../src/middleware/verifyToken.js';
import { notificationsRouter } from '../src/routes/notifications.js';
import { resumesRouter } from '../src/routes/resumes.js';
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

let streamClosed: () => void;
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
    workerApp.post('/generate/stream', (req, res) => {
        if (req.body.prompt === 'offline') return res.sendStatus(500);
        res.type('text/event-stream');
        res.write('data: {"token":"one"}\n\n');
        if (req.body.prompt === 'pause') {
            res.once('close', () => streamClosed());
            return;
        }
        res.end('data: [DONE]\n\n');
    });
    workerApp.post('/generate/job-draft/stream', (req, res) => {
        if (req.body.prompt === 'offline') return res.sendStatus(500);
        res.type('text/event-stream');
        const fieldsEvent = {
            type: 'fields',
            fields: {
                title: 'Senior Go Engineer',
                location: 'Casablanca',
                employmentType: 'FULL_TIME',
                workArrangement: 'HYBRID',
                salaryMin: 25000,
                salaryMax: 35000,
                deadline: null,
                skills: [{ name: 'Go', isRequired: true }],
            },
            shouldGenerateDescription: true,
            note: null,
            echoedContextKeys: Object.keys(req.body.current_job ?? {}),
            echoedSkillCount: Array.isArray(req.body.available_skills) ? req.body.available_skills.length : 0,
        };
        res.write(`data: ${JSON.stringify(fieldsEvent)}\n\n`);
        res.write('data: {"type":"description_token","token":"Build resilient APIs."}\n\n');
        if (req.body.prompt === 'pause') {
            res.once('close', () => streamClosed());
            return;
        }
        res.end('data: [DONE]\n\n');
    });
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
    app.use('/api/ats/skills', skillsRouter);
    app.use('/api/ats/jobs', jobsRouter);
    app.use('/api/ats/audit-logs', auditLogsRouter);
    app.use('/api/ats/ai', aiRouter);
    app.use('/api/ats/analytics', analyticsRouter);
    app.use('/api/ats/recent-activity', recentActivityRouter);
    app.use('/api/ats/avatars', avatarsRouter);
    app.use('/api/ats/resumes', resumesRouter);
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
    await prisma.notification.deleteMany({
        where: { userId: { in: [hrUserId, otherHrUserId, adminUserId, applicantAId, applicantBId] } },
    });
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

        const notices = collectEvents(hrSocket, 'notification:new');
        const hrJobsCreated = collectEvents(hrSocket, 'job:created');
        const applicantJobsCreated = collectEvents(applicantSocket, 'job:created');
        const hrJobsDeleted = collectEvents(hrSocket, 'job:deleted');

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
        for (const workArrangement of [undefined, null, 'INVALID']) {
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
                workArrangement: 'HYBRID', salaryMin: 500, salaryMax: 900,
                status: 'OPEN',
                employmentType: 'FULL_TIME',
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
            q: openTitle.toUpperCase(), salaryMin: '500', salaryMax: '900',
            workArrangement: 'HYBRID', sortBy: 'title', order: 'asc',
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

        // Any HR or ADMIN can modify jobs, whereas applicants are forbidden
        const applicantPatch = await api(`/api/ats/jobs/${draftJobId}`, {
            method: 'PATCH',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ location: 'Remote' }),
        });
        assert.equal(applicantPatch.status, 403);

        const otherHrPatch = await api(`/api/ats/jobs/${draftJobId}`, {
            method: 'PATCH',
            token: tokenFor(otherHrUserId, 'ROLE_HR'),
            body: JSON.stringify({ location: 'Remote' }),
        });
        assert.equal(otherHrPatch.status, 200);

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
            body: JSON.stringify({ title: `Temp ${randomUUID().slice(0, 8)}`, workArrangement: 'REMOTE', status: 'DRAFT' }),
        });
        assert.equal(tempCreate.status, 201);
        const tempJobId = (await tempCreate.json()).id;
        createdJobIds.push(tempJobId);

        const deleted = await api(`/api/ats/jobs/${tempJobId}`, {
            method: 'DELETE',
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(deleted.status, 204);
        await hrJobsDeleted.waitFor(e => e.jobId === tempJobId);
        for (const type of ['JOB_CREATED', 'JOB_UPDATED', 'JOB_DELETED'] as const) {
            const notice = await notices.waitFor(n => n.type === type);
            const stored = await prisma.notification.findUniqueOrThrow({ where: { id: notice.id } });
            assert.equal(stored.type, type);
            assert.equal(stored.userId, hrUserId);
        }

        assert.equal(
            applicantJobsCreated.events.some(e => e.jobId === draftJobId),
            false,
            'Applicants must not receive DRAFT job broadcasts',
        );
    });

    it('orders real salary ties across pages and excludes nonmatching job ranges', async () => {
        const key = randomUUID();
        const rows = [];
        for (const salaryMin of [900, 500, 500]) {
            const row = await prisma.job.create({
                data: { createdBy: hrUserId, title: 'Engineer', description: key, status: 'OPEN',
                    workArrangement: 'REMOTE', salaryMin, salaryMax: salaryMin + 100 },
            });
            rows.push(row.id);
            createdJobIds.push(row.id);
        }
        const path = '/api/ats/jobs?q=' + key + '&workArrangement=REMOTE&limit=1&sortBy=salaryMin';
        for (const [page, id] of [rows[1], rows[2], rows[0]].entries()) {
            const response = await (await api(path + '&order=asc&page=' + (page + 1))).json();
            assert.equal(response.totalPages, 3);
            assert.equal(response.items[0].id, id);
        }
        const overlapping = await (await api(path + '&order=desc&salaryMin=501')).json();
        assert.equal(overlapping.total, 3);
        const highest = await (await api(path + '&order=desc&salaryMin=601')).json();
        assert.equal(highest.total, 1);
        assert.equal(highest.items[0].id, rows[0]);
        assert.equal((await (await api(path + '&salaryMax=499')).json()).total, 0);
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
        await hrNotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'NEW_APPLICANT');
        await appANotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'APPLICATION_RECEIVED');

        // Applying must NOT auto-trigger AI analysis; HR requests it manually.
        const beforeAnalyze = await (
            await api(`/api/ats/applications/${applicationAId}`, { token: tokenFor(hrUserId, 'ROLE_HR') })
        ).json();
        assert.deepEqual(beforeAnalyze.aiAnalyses, []);
        assert.equal(hrAiStarted.events.length, 0);
        assert.equal(
            (await api(`/api/ats/applications/${applicationAId}/analyze`, {
                method: 'POST',
                token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            })).status,
            403,
        );

        const analyzeA = await api(`/api/ats/applications/${applicationAId}/analyze`, {
            method: 'POST',
            token: tokenFor(otherHrUserId, 'ROLE_HR'),
        });
        assert.equal(analyzeA.status, 202);
        await hrAiStarted.waitFor(e => e.applicationId === applicationAId);
        const readyPayload = await hrAiReady.waitFor(e => e.applicationId === applicationAId);
        assert.equal(readyPayload.matchScore, 92);
        assert.equal(readyPayload.skillMatches?.[0]?.skillName, 'TypeScript');
        assert.equal(readyPayload.skillMatches?.[0]?.matchType, 'EXACT');
        await hrNotifications.waitFor(n => n.applicationId === applicationAId && n.type === 'AI_ANALYSIS_READY');

        // Any HR sees it is already analyzed and cannot accidentally duplicate-run /analyze
        const duplicateAnalyze = await api(`/api/ats/applications/${applicationAId}/analyze`, {
            method: 'POST',
            token: tokenFor(hrUserId, 'ROLE_HR'),
        });
        assert.equal(duplicateAnalyze.status, 409);
        assert.equal((await duplicateAnalyze.json()).error, 'ALREADY_ANALYZED');

        const search = '/api/ats/applications?recommendation=STRONG_MATCH&sortBy=updatedAt&order=desc';
        const matches = await (await api(search, { token: tokenFor(hrUserId, 'ROLE_HR') })).json();
        assert.ok(matches.items.some((item: { id: number }) => item.id === applicationAId));
        assert.equal((await api(search, { token: tokenFor(applicantAId, 'ROLE_APPLICANT') })).status, 403);

        // ApplicantB also applies for withdrawal & isolation checks, then HR manually triggers AI analysis
        const submitB = await api('/api/ats/applications', {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ jobId: openJobId, resumeId: resumeBId }),
        });
        assert.equal(submitB.status, 201);
        applicationBId = (await submitB.json()).id;
        assert.equal(
            (await api(`/api/ats/applications/${applicationBId}/analyze`, {
                method: 'POST',
                token: tokenFor(hrUserId, 'ROLE_HR'),
            })).status,
            202,
        );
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
        assert.deepEqual(
            applicantList.items[0].history.map((entry: { toStatus: { name: string } }) => entry.toStatus.name),
            ['Applied', 'Interview'],
        );
        assert.equal(applicantList.items[0].history[1].comment, undefined);
        assert.equal(applicantList.items[0].history[1].changedBy, undefined);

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
        const latest = await (await api(search + '&jobId=' + openJobId, { token: tokenFor(hrUserId, 'ROLE_HR') })).json();
        assert.deepEqual(latest.items.map((row: { id: number }) => row.id), [applicationBId]);
        assert.equal(appAAiReady.events.length, 0, 'Applicants must never receive AI analysis events');

        // Notifications REST API: list, single mark-read + idempotency, ownership 404, read-all
        const listNotifsRes = await api('/api/ats/notifications?page=1&limit=10', {
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(listNotifsRes.status, 200);
        const listNotifs = await listNotifsRes.json();
        assert.equal(listNotifs.unreadCount, 3);
        assert.equal(listNotifs.totalPages, 1);
        const firstNotifId: number = listNotifs.items[0].id;

        const unreadNotifs = await (
            await api('/api/ats/notifications?page=1&limit=10&isRead=false', {
                token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            })
        ).json();
        assert.equal(unreadNotifs.total, listNotifs.unreadCount);
        assert.equal(unreadNotifs.readCount, 0);
        assert.ok(unreadNotifs.items.every((notification: { isRead: boolean }) => !notification.isRead));

        assert.equal(
            (await api('/api/ats/notifications?isRead=unread', {
                token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
            })).status,
            400,
        );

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

        assert.ok(listNotifs.items.some((n: { type: string }) => n.type === 'RESUME_UPLOADED'));
        const deleted = collectEvents(applicantASocket, 'notification:deleted');
        const path = '/api/ats/notifications/' + firstNotifId;
        for (const [sub, expected] of [[applicantBId, 404], [applicantAId, 204], [applicantAId, 404]] as const) {
            assert.equal((await api(path, { method: 'DELETE', token: tokenFor(sub, 'ROLE_APPLICANT') })).status, expected);
        }
        await deleted.waitFor(event => event.notificationId === firstNotifId);
        assert.equal(deleted.events.length, 1);

        const clearReadRes = await api('/api/ats/notifications/read', {
            method: 'DELETE',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        });
        assert.equal(clearReadRes.status, 200);
        const clearRead = await clearReadRes.json();
        assert.equal(clearRead.deletedCount, 2);
        assert.ok(clearRead.deletedAt);
        await deleted.waitFor(event => event.allRead === true);
        assert.equal(deleted.events.length, 2);

        const clearReadAgain = await (await api('/api/ats/notifications/read', {
            method: 'DELETE',
            token: tokenFor(applicantAId, 'ROLE_APPLICANT'),
        })).json();
        assert.deepEqual(clearReadAgain, { deletedCount: 0, deletedAt: null });
        assert.equal(deleted.events.length, 2);

        const jobEvents = await prisma.notification.findMany({ where: { userId: hrUserId } });
        assert.ok(jobEvents.some(n => n.type === 'JOB_CREATED'));

        // Withdraw applicationB, then verify terminal transition guard blocks second withdraw
        const withdrawRes = await api(`/api/ats/applications/${applicationBId}/withdraw`, {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ version: 1 }),
        });
        assert.equal(withdrawRes.status, 200);
        assert.equal((await withdrawRes.json()).status.name, 'Withdrawn');

        await hrNotifications.waitFor(n => n.type === 'APPLICATION_WITHDRAWN' && n.applicationId === applicationBId);
        const withdrawTwice = await api(`/api/ats/applications/${applicationBId}/withdraw`, {
            method: 'POST',
            token: tokenFor(applicantBId, 'ROLE_APPLICANT'),
            body: JSON.stringify({ version: 2 }),
        });
        assert.equal(withdrawTwice.status, 409);
        assert.equal((await withdrawTwice.json()).error, 'INVALID_STATUS_TRANSITION');
    });

    it('delivers the first token before completion and cancels the worker on disconnect', { timeout: 5000 }, async () => {
        const closed = new Promise<void>(resolve => { streamClosed = resolve; });
        const response = await api('/api/ats/ai/stream', {
            method: 'POST', token: tokenFor(randomUUID(), 'ROLE_HR'), body: JSON.stringify({ prompt: 'pause' }),
        });
        const reader = response.body!.getReader();
        assert.match(new TextDecoder().decode((await reader.read()).value), /one/);
        await reader.cancel();
        await closed;
    });

    it('streams authenticated prompts and limits both AI endpoints per user', async () => {
        const token = tokenFor(randomUUID(), 'ROLE_HR');
        const stream = (prompt: string, auth = token) => api('/api/ats/ai/stream', {
            method: 'POST', token: auth, body: JSON.stringify({ prompt }),
        });
        assert.equal((await stream('test', '')).status, 401);
        for (const prompt of [' ', 'x\0', 'x'.repeat(4001)]) assert.equal((await stream(prompt)).status, 400);
        assert.equal((await stream('offline')).status, 502);
        for (let i = 0; i < 6; i++) {
            const response = await stream('test');
            assert.match(response.headers.get('content-type')!, /text\/event-stream/);
            assert.equal(response.headers.get('x-accel-buffering'), 'no');
            assert.equal(await response.text(), 'data: {"token":"one"}\n\ndata: [DONE]\n\n');
        }
        const retry = () => api('/api/ats/applications/999999/reanalyze', { method: 'POST', token });
        for (let i = 0; i < 10; i++) assert.equal((await retry()).status, 404);
        for (const limited of [await stream('test'), await retry()]) {
            assert.equal(limited.status, 429);
            assert.ok(Number(limited.headers.get('retry-after')) > 0);
            assert.equal((await limited.json()).error, 'RATE_LIMIT_EXCEEDED');
        }
        assert.equal((await stream('test', tokenFor(applicantBId, 'ROLE_APPLICANT'))).status, 403);
        assert.equal((await stream('test', tokenFor(randomUUID(), 'ROLE_ADMIN'))).status, 200);
    });

    it('streams structured job draft fields and description tokens with sanitization and auth', async () => {
        const hrToken = tokenFor(randomUUID(), 'ROLE_HR');
        const draft = (body: Record<string, unknown>, auth = hrToken) =>
            api('/api/ats/ai/job-draft/stream', {
                method: 'POST',
                token: auth,
                body: JSON.stringify(body),
            });

        assert.equal((await draft({ prompt: 'Go engineer' }, '')).status, 401);
        assert.equal((await draft({ prompt: 'Go engineer' }, tokenFor(applicantBId, 'ROLE_APPLICANT'))).status, 403);
        for (const prompt of [' ', 'x\0', 'x'.repeat(4001)]) {
            assert.equal((await draft({ prompt })).status, 400);
        }
        assert.equal((await draft({ prompt: 'offline' })).status, 502);

        const response = await draft({
            prompt: 'Senior Go engineer in Casablanca, hybrid, 25k-35k MAD',
            currentJob: {
                title: 'Old title',
                description: 'Existing desc',
                ignoredField: 'should-not-forward',
                skills: ['TypeScript', 'typescript', '  '],
            },
            availableSkills: ['Go', 'go', 'PostgreSQL', ''],
        });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type')!, /text\/event-stream/);
        assert.equal(response.headers.get('x-accel-buffering'), 'no');
        const payload = await response.text();
        assert.match(payload, /"type":"fields"/);
        assert.match(payload, /"title":"Senior Go Engineer"/);
        assert.match(payload, /"echoedSkillCount":2/);
        assert.doesNotMatch(payload, /ignoredField/);
        assert.match(payload, /"type":"description_token","token":"Build resilient APIs\."/);
        assert.match(payload, /data: \[DONE\]/);
    });

    function createSkill(name: unknown, token?: string) {
        return api('/api/ats/skills', { method: 'POST', token, body: JSON.stringify({ name }) });
    }

    it('requires staff authorization and validates skill names before writing', async () => {
        const hr = tokenFor(hrUserId, 'ROLE_HR');
        assert.equal((await createSkill('TypeScript')).status, 401);
        assert.equal((await createSkill('TypeScript', tokenFor(applicantAId, 'ROLE_APPLICANT'))).status, 403);
        for (const name of [undefined, null, 123, {}, ['SQL'], '', ' \t ', 'A\0B', 'x'.repeat(101)]) {
            const response = await createSkill(name, hr);
            assert.equal(response.status, 400);
            assert.equal((await response.json()).error, 'VALIDATION_FAILED');
        }
        const duplicate = await createSkill('  tYpEsCrIpT  ', hr);
        assert.equal(duplicate.status, 409);
        assert.equal((await duplicate.json()).error, 'SKILL_EXISTS');
    });

    it('lets staff create catalog skills and attach them to jobs', async t => {
        const hr = tokenFor(hrUserId, 'ROLE_HR');
        for (const [userId, role] of [[adminUserId, 'ROLE_ADMIN'], [hrUserId, 'ROLE_HR']] as const) {
            const name = ('C++ ' + randomUUID()).padEnd(100, 'x');
            const response = await createSkill(name, tokenFor(userId, role));
            assert.equal(response.status, 201);
            const skill = await response.json();
            assert.ok(Number.isInteger(skill.id) && skill.id > 0);
            t.after(async () => {
                await prisma.jobSkill.deleteMany({ where: { jobId: draftJobId, skillId: skill.id } });
                await prisma.skill.delete({ where: { id: skill.id } });
            });
            assert.deepEqual(skill, { id: skill.id, name });
            const preceding = await prisma.skill.count({ where: { name: { lt: name } } });
            const catalog = await (await api('/api/ats/skills?limit=1&page=' + (preceding + 1), { token: hr })).json();
            assert.deepEqual(catalog.items, [skill]);
            const attached = await api('/api/ats/jobs/' + draftJobId + '/skills', {
                method: 'POST', token: hr, body: JSON.stringify({ skillId: skill.id, isRequired: true }),
            });
            assert.equal(attached.status, 201);
            assert.deepEqual((await attached.json()).skill, skill);
            const where = { entityType: 'skill', entityId: skill.id, userId };
            const logs = await prisma.auditLog.findMany({ where: { ...where, action: 'SKILL_CREATED' } });
            assert.equal(logs.length, 1);
            assert.deepEqual(logs[0].newValues, { name });
            assert.equal(await prisma.activityEvent.count({ where: { ...where, eventType: 'SKILL_CREATED' } }), 1);
        }
    });

    it('trims skill names and creates only one row for concurrent case variants', async t => {
        const name = 'API-' + randomUUID();
        const responses = await Promise.all([
            createSkill(' ' + name, tokenFor(hrUserId, 'ROLE_HR')),
            createSkill(name.toLowerCase() + ' ', tokenFor(adminUserId, 'ROLE_ADMIN')),
        ]);
        t.after(async () => {
            await prisma.skill.deleteMany({ where: { name: { equals: name, mode: 'insensitive' } } });
        });
        assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
        assert.equal((await responses.find(r => r.status === 409)!.json()).error, 'SKILL_EXISTS');
        const skill = await responses.find(r => r.status === 201)!.json();
        assert.equal(skill.name.toLowerCase(), name.toLowerCase());
        const rows = await prisma.skill.findMany({ where: { name: { equals: name, mode: 'insensitive' } } });
        assert.deepEqual(rows, [skill]);
    });

    it('keeps audit data private and paginates recent staff activity deterministically', async () => {
        const admin = tokenFor(adminUserId, 'ROLE_ADMIN');
        const hr = tokenFor(hrUserId, 'ROLE_HR');
        const applicant = tokenFor(applicantAId, 'ROLE_APPLICANT');
        const audit = '/api/ats/audit-logs';
        const feed = '/api/ats/recent-activity';
        for (const path of [audit, feed]) {
            assert.equal((await api(path)).status, 401);
            assert.equal((await api(path, { token: applicant })).status, 403);
            for (const query of ['limit=101', 'dateFrom=2026-02-30', 'dateFrom=2026-02-01&dateTo=2026-01-01']) {
                assert.equal((await api(path + '?' + query, { token: admin })).status, 400);
            }
        }
        for (const query of ['jobId=0', 'eventType=', 'entityType=x&entityType=y']) {
            assert.equal((await api(feed + '?' + query, { token: hr })).status, 400);
        }

        const action = randomUUID();
        const userId = randomUUID();
        const fields = { entityType: 'job', userId };
        try {
            for (const [entityId, timestamp] of ['23:59:59.999', '23:59:59.999', '00:00:00.000'].entries()) {
                const day = entityId === 2 ? '02' : '01';
                const data = { ...fields, entityId, createdAt: new Date('2026-05-' + day + 'T' + timestamp + 'Z') };
                await prisma.auditLog.create({ data: { ...data, action, newValues: { private: true } } });
                await prisma.activityEvent.create({
                    data: { ...data, eventType: action, jobId: openJobId, metadata: { private: true } },
                });
            }
            const filters = '&entityType=job&dateFrom=2026-05-01&dateTo=2026-05-01&limit=1';
            for (const [path, token] of [
                [audit + '?action=' + action + '&userId=' + userId, admin],
                [feed + '?eventType=' + action + '&jobId=' + openJobId, hr],
            ]) {
                for (const page of [1, 2, 3]) {
                    const response = await api(path + filters + '&page=' + page, { token });
                    assert.equal(response.status, 200);
                    const result = await response.json();
                    assert.equal(result.total, 2);
                    assert.equal(result.totalPages, 2);
                    assert.equal(result.page, page);
                    if (page === 3) {
                        assert.deepEqual(result.items, []);
                        continue;
                    }
                    const item = result.items[0];
                    assert.equal(item.entityId, 2 - page);
                    if (token === hr) {
                        assert.deepEqual(Object.keys(item).sort(), ['createdAt', 'entityId', 'entityType', 'eventType', 'id', 'jobId']);
                    } else {
                        assert.deepEqual(item.newValues, { private: true });
                    }
                }
            }
            const otherJob = await api(feed + '?eventType=' + action + '&jobId=' + draftJobId, { token: admin });
            assert.equal(otherJob.status, 200);
            assert.equal((await otherJob.json()).total, 0);
        } finally {
            await prisma.activityEvent.deleteMany({ where: { eventType: action } });
            await prisma.auditLog.deleteMany({ where: { action } });
        }
    });

    it('restricts audit records to admins and scopes analytics to a job', async () => {
        const path = '/api/ats/audit-logs';
        const token = tokenFor(adminUserId, 'ROLE_ADMIN');
        assert.equal((await api(path)).status, 401);
        assert.equal((await api(path, { token: tokenFor(hrUserId, 'ROLE_HR') })).status, 403);
        for (const query of ['userId=bad', 'action=', 'dateFrom=bad', 'page=0']) {
            assert.equal((await api(path + '?' + query, { token })).status, 400);
        }
        const filter = '?action=JOB_CREATED&entityType=job&userId=' + hrUserId + '&limit=1&dateFrom=2000-01-01';
        const page = await (await api(path + filter, { token })).json();
        assert.equal(page.items.length, 1);
        assert.ok(page.totalPages >= 2);
        assert.equal(page.items[0].userId, hrUserId);
        assert.equal(page.items[0].action, 'JOB_CREATED');
        const next = await (await api(path + filter + '&page=2', { token })).json();
        assert.notEqual(next.items[0].id, page.items[0].id);
        const summary = await (await api('/api/ats/analytics?jobId=' + openJobId, { token })).json();
        assert.equal(summary.dailyApplications.reduce((n: number, row: { count: number }) => n + row.count, 0), 2);
        assert.deepEqual(summary.recommendations, [{ recommendation: 'STRONG_MATCH', count: 1 }]);
        assert.ok(summary.recentActivity.every((row: { jobId: number }) => row.jobId === openJobId));
        assert.ok(summary.recentActivity.some((row: { eventType: string }) => row.eventType === 'AI_ANALYSIS_COMPLETED'));
        assert.equal((await api('/api/ats/analytics', { token })).status, 200);
    });

    it('restricts resume deletion, detaches applications, and removes PDFs from disk', async () => {
        const token = tokenFor(applicantAId, 'ROLE_APPLICANT');
        const admin = tokenFor(adminUserId, 'ROLE_ADMIN');
        const upload = await api('/api/ats/resumes', { method: 'POST', token, body: pdfForm('unused.pdf') });
        const unused = (await upload.json()).resume.id;
        createdResumeIds.push(unused);
        for (const id of [unused, resumeAId]) {
            const row = await prisma.resume.findUniqueOrThrow({ where: { id } });
            const path = '/api/ats/resumes/' + id;
            for (const denied of [tokenFor(applicantBId, 'ROLE_APPLICANT'), tokenFor(hrUserId, 'ROLE_HR')]) {
                assert.equal((await api(path, { method: 'DELETE', token: denied })).status, 404);
            }
            assert.equal((await api(path, { method: 'DELETE', token: id === unused ? admin : token })).status, 204);
            assert.equal((await api(path, { method: 'DELETE', token })).status, 404);
            assert.equal((await api(path + '/download', { token: admin })).status, 404);
            const file = join(uploadDir, row.storagePath);
            await assert.rejects(access(file), { code: 'ENOENT' });
            assert.equal(await prisma.resumeExtraction.count({ where: { resumeId: id } }), 0);
        }
        const appAfter = await prisma.application.findUniqueOrThrow({ where: { id: applicationAId } });
        assert.equal(appAfter.resumeId, null);
        assert.equal((await (await api('/api/ats/resumes', { token })).json()).items.length, 0);
        assert.equal(await prisma.notification.count({ where: { userId: applicantAId, type: 'RESUME_DELETED' } }), 2);
        assert.equal((await api('/api/ats/applications/' + applicationAId + '/reanalyze', {
            method: 'POST', token: admin,
        })).status, 400);
    });

    it('deletes an unused resume once across concurrent requests and prevents reuse', async () => {
        const userId = randomUUID();
        const token = tokenFor(userId, 'ROLE_APPLICANT');
        const upload = await api('/api/ats/resumes', { method: 'POST', token, body: pdfForm('concurrent.pdf') });
        assert.equal(upload.status, 201);
        const id = (await upload.json()).resume.id;
        createdResumeIds.push(id);
        const path = '/api/ats/resumes/' + id;
        assert.equal((await api(path, { method: 'DELETE' })).status, 401);
        assert.equal((await api('/api/ats/resumes/0', { method: 'DELETE', token })).status, 400);
        const remove = () => api(path, { method: 'DELETE', token });
        const results = await Promise.all([remove(), remove()]);
        assert.deepEqual(results.map(r => r.status).sort(), [204, 404]);
        const row = await prisma.resume.findUniqueOrThrow({ where: { id } });
        assert.ok(row.deletedAt);
        await assert.rejects(access(join(uploadDir, row.storagePath)), { code: 'ENOENT' });
        assert.equal(await prisma.auditLog.count({ where: { userId, entityId: id, action: 'RESUME_DELETED' } }), 1);
        assert.equal(await prisma.notification.count({ where: { userId, type: 'RESUME_DELETED' } }), 1);
        assert.equal((await api('/api/ats/applications', {
            method: 'POST', token, body: JSON.stringify({ jobId: openJobId, resumeId: id }),
        })).status, 404);
        await prisma.notification.deleteMany({ where: { userId } });
    });

    it('validates avatar signatures, size, replacement and ownership', async () => {
        const path = '/api/ats/avatars';
        const token = tokenFor(applicantAId, 'ROLE_APPLICANT');
        for (const method of ['GET', 'POST', 'DELETE']) {
            assert.equal((await api(path, { method })).status, 401);
        }
        async function send(data: Uint8Array<ArrayBuffer>, type: string) {
            const body = new FormData();
            body.set('file', new Blob([data], { type }), 'image');
            return api(path, { method: 'POST', token, body });
        }
        assert.equal((await api(path, { method: 'POST', token })).status, 400);
        assert.equal((await send(Buffer.from('fake'), 'image/png')).status, 415);
        assert.equal((await send(new Uint8Array(5242881), 'image/png')).status, 413);
        let lastAvatarBytes: Buffer | undefined;
        for (const [type, signature] of [['image/png', '89504e470d0a1a0a'], ['image/jpeg', 'ffd8ff'], ['image/webp', '524946460000000057454250']]) {
            assert.equal((await send(Buffer.from(signature, 'hex'), type)).status, 415);
            const image = sharp({ create: { width: 32, height: 32, channels: 3, background: '#159876' } });
            const data = await (type === 'image/png' ? image.png() : type === 'image/jpeg' ? image.jpeg() : image.webp()).toBuffer();
            assert.equal((await send(data, type)).status, 201);
            assert.equal((await send(data, type === 'image/png' ? 'image/jpeg' : 'image/png')).status, 415);
            assert.equal((await send(data.subarray(0, data.length / 2), type)).status, 415);
            const response = await api(path, { token });
            assert.equal(response.headers.get('content-type'), type);
            assert.deepEqual(Buffer.from(await response.arrayBuffer()), data);
            lastAvatarBytes = data;
        }
        const other = tokenFor(applicantBId, 'ROLE_APPLICANT');
        const hr = tokenFor(hrUserId, 'ROLE_HR');
        assert.equal((await api(path + '/not-a-uuid', { token: hr })).status, 400);
        const applicantView = await api(path + '/' + applicantAId, { token: other });
        assert.equal(applicantView.status, 200);
        assert.deepEqual(Buffer.from(await applicantView.arrayBuffer()), lastAvatarBytes);
        const staffView = await api(path + '/' + applicantAId, { token: hr });
        assert.equal(staffView.status, 200);
        assert.deepEqual(Buffer.from(await staffView.arrayBuffer()), lastAvatarBytes);
        assert.equal((await api(path + '/' + applicantBId, { token: hr })).status, 204);
        assert.equal((await api(path, { token: other })).status, 204);
        assert.equal((await api(path, { method: 'DELETE', token: other })).status, 404);
        assert.equal((await api(path, { method: 'DELETE', token })).status, 204);
        await assert.rejects(access(join(uploadDir, 'avatars', applicantAId)), { code: 'ENOENT' });
        assert.equal((await api(path, { method: 'DELETE', token })).status, 404);
        assert.equal((await api(path, { token })).status, 204);
    });
});

import 'dotenv/config';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import express, { type ErrorRequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { applicationsRouter } from '../src/routes/applications.js';
import { jobsRouter } from '../src/routes/jobs.js';
import { resumesRouter } from '../src/routes/resumes.js';
import type { UserRole } from '../src/middleware/verifyToken.js';
import { prisma } from '../src/prisma.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function signToken(role: UserRole, sub = randomUUID()): string {
    return jwt.sign(
        { sub, email: `${role.toLowerCase()}@ats.test`, role },
        privateKey,
        { algorithm: 'RS256', expiresIn: 3600 },
    );
}

async function jsonBody<T>(res: globalThis.Response): Promise<T> {
    return (await res.json()) as T;
}

function listen(server: Server): Promise<string> {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address() as AddressInfo;
            resolve(`http://127.0.0.1:${address.port}`);
        });
    });
}

function closeServer(server: Server): Promise<void> {
    return new Promise((resolve, reject) => {
        server.close(err => (err ? reject(err) : resolve()));
    });
}

let apiServer: Server;
let workerServer: Server;
let baseUrl = '';
let uploadDir = '';

before(async () => {
    process.env.JWT_PUBLIC_KEY = publicKey;
    uploadDir = await mkdtemp(join(tmpdir(), 'ats-uploads-'));
    process.env.RESUME_UPLOAD_DIR = uploadDir;

    workerServer = createServer((req, res) => {
        if (req.method !== 'POST' || req.url !== '/parse') {
            res.writeHead(404).end();
            return;
        }
        let raw = '';
        req.setEncoding('utf8');
        req.on('data', chunk => {
            raw += chunk;
        });
        req.on('end', () => {
            const payload = JSON.parse(raw) as {
                application_id: number;
                resume_id: number;
                job_title: string;
            };
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({
                status: 'COMPLETED',
                application_id: payload.application_id,
                resume_id: payload.resume_id,
                job_title: payload.job_title,
                extracted_text: 'Jane Doe - TypeScript and PostgreSQL Engineer',
                evaluation: {
                    summary: 'Strong backend TypeScript experience.',
                    match_score: 88,
                    recommendation: 'STRONG_MATCH',
                    skills: [],
                },
            }));
        });
    });
    process.env.AI_WORKER_URL = await listen(workerServer);

    const app = express();
    app.use(express.json());
    app.use('/api/ats/jobs', jobsRouter);
    app.use('/api/ats/resumes', resumesRouter);
    app.use('/api/ats/applications', applicationsRouter);
    app.get('/api/ats/statuses', async (_req, res) => {
        const statuses = await prisma.applicationStatus.findMany({
            orderBy: [{ position: 'asc' }, { id: 'asc' }],
        });
        res.json(statuses);
    });
    const handleError: ErrorRequestHandler = (error, _req, res, next) => {
        if (res.headersSent) {
            next(error);
            return;
        }
        res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: String(error) });
    };
    app.use(handleError);

    apiServer = createServer(app);
    baseUrl = await listen(apiServer);
});

after(async () => {
    if (apiServer) await closeServer(apiServer);
    if (workerServer) await closeServer(workerServer);
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
    await prisma.$disconnect();
});

test('GET /api/ats/statuses returns seeded Kanban columns in board order', async () => {
    const res = await fetch(`${baseUrl}/api/ats/statuses`);
    assert.equal(res.status, 200);
    const statuses = await jsonBody<{ id: number; name: string; position: number; isTerminal: boolean }[]>(res);
    assert.ok(statuses.length >= 7);
    assert.equal(statuses[0]?.name, 'Applied');
    assert.equal(statuses[0]?.isTerminal, false);
    assert.ok(statuses.some(s => s.name === 'Withdrawn' && s.isTerminal));
});

test('protected routes reject missing or invalid tokens with 401 UNAUTHORIZED', async () => {
    const missing = await fetch(`${baseUrl}/api/ats/applications`);
    assert.equal(missing.status, 401);
    const missingBody = await jsonBody<{ error: string }>(missing);
    assert.equal(missingBody.error, 'UNAUTHORIZED');

    const invalid = await fetch(`${baseUrl}/api/ats/applications`, {
        headers: { authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(invalid.status, 401);
    const invalidBody = await jsonBody<{ error: string }>(invalid);
    assert.equal(invalidBody.error, 'UNAUTHORIZED');
});

test('resume upload, application submission, AI analysis, Kanban locking, and withdrawal flow', async () => {
    const hrToken = signToken('ROLE_HR');
    const applicantToken = signToken('ROLE_APPLICANT');

    const statusesRes = await fetch(`${baseUrl}/api/ats/statuses`);
    const statuses = await jsonBody<{ id: number; name: string }[]>(statusesRes);
    const screening = statuses.find(s => s.name === 'Screening');
    assert.ok(screening, 'Screening status must be seeded');

    const jobRes = await fetch(`${baseUrl}/api/ats/jobs`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${hrToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ title: 'Senior Backend Engineer', workArrangement: 'ON_SITE', status: 'OPEN' }),
    });
    assert.equal(jobRes.status, 201);
    const job = await jsonBody<{ id: number }>(jobRes);

    const form = new FormData();
    const validPdf = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n';
    form.append('file', new Blob([validPdf], { type: 'application/pdf' }), 'resume.pdf');

    const resumeRes = await fetch(`${baseUrl}/api/ats/resumes`, {
        method: 'POST',
        headers: { authorization: `Bearer ${applicantToken}` },
        body: form,
    });
    assert.equal(resumeRes.status, 201);
    const { resume } = await jsonBody<{ resume: { id: number } }>(resumeRes);

    const applyRes = await fetch(`${baseUrl}/api/ats/applications`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${applicantToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({
            jobId: job.id,
            resumeId: resume.id,
            coverLetter: 'Looking forward to contributing.',
        }),
    });
    assert.equal(applyRes.status, 201);
    const created = await jsonBody<{ id: number; version: number }>(applyRes);
    assert.equal(created.version, 1);

    const duplicateRes = await fetch(`${baseUrl}/api/ats/applications`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${applicantToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ jobId: job.id, resumeId: resume.id }),
    });
    assert.equal(duplicateRes.status, 409);
    const duplicateBody = await jsonBody<{ error: string }>(duplicateRes);
    assert.equal(duplicateBody.error, 'ALREADY_APPLIED');

    const analyzeRes = await fetch(`${baseUrl}/api/ats/applications/${created.id}/analyze`, {
        method: 'POST',
        headers: { authorization: `Bearer ${hrToken}` },
    });
    assert.equal(analyzeRes.status, 202);

    let completed = false;
    for (let attempt = 0; attempt < 50; attempt++) {
        const analysis = await prisma.aiAnalysis.findFirst({ where: { applicationId: created.id } });
        if (analysis?.analysisStatus === 'COMPLETED') {
            assert.equal(analysis.recommendation, 'STRONG_MATCH');
            assert.equal(analysis.matchScore?.toNumber(), 88);
            completed = true;
            break;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(completed, 'Background AI analysis should reach COMPLETED');

    const moveRes = await fetch(`${baseUrl}/api/ats/applications/${created.id}/status`, {
        method: 'PATCH',
        headers: {
            authorization: `Bearer ${hrToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ statusId: screening.id, version: 1, comment: 'Strong profile' }),
    });
    assert.equal(moveRes.status, 200);
    const moved = await jsonBody<{ version: number; statusId: number }>(moveRes);
    assert.equal(moved.version, 2);
    assert.equal(moved.statusId, screening.id);

    const staleMoveRes = await fetch(`${baseUrl}/api/ats/applications/${created.id}/status`, {
        method: 'PATCH',
        headers: {
            authorization: `Bearer ${hrToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ statusId: screening.id, version: 1 }),
    });
    assert.equal(staleMoveRes.status, 409);
    const staleBody = await jsonBody<{ error: string }>(staleMoveRes);
    assert.equal(staleBody.error, 'VERSION_CONFLICT');

    const withdrawRes = await fetch(`${baseUrl}/api/ats/applications/${created.id}/withdraw`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${applicantToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ version: 2 }),
    });
    assert.equal(withdrawRes.status, 200);
    const withdrawn = await jsonBody<{ version: number; status: { name: string } }>(withdrawRes);
    assert.equal(withdrawn.version, 3);
    assert.equal(withdrawn.status.name, 'Withdrawn');
});

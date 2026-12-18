import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { prisma } from '../src/prisma.js';
import { gdprRouter } from '../src/routes/gdpr.js';

function restoreEnv(key: string, previous: string | undefined) {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
}

const app = express();
app.use(express.json());
app.use('/api/ats/gdpr', gdprRouter);
app.use(errorHandler);

const server = createServer(app);
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const previousPublicKey = process.env.JWT_PUBLIC_KEY;
let url: string;

function signToken(sub: string, role: 'ROLE_APPLICANT' | 'ROLE_HR' | 'ROLE_ADMIN') {
    return jwt.sign({ sub, role, email: `${sub}@example.org` }, keys.privateKey, {
        algorithm: 'RS256',
        expiresIn: '1h',
    });
}

async function request(path: string, options: { method?: string; token?: string } = {}) {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const response = await fetch(url + path, {
        method: options.method ?? 'GET',
        headers,
    });
    const raw = await response.text();
    return {
        status: response.status,
        headers: response.headers,
        raw,
        body: raw ? JSON.parse(raw) : null,
    };
}

before(async () => {
    process.env.JWT_PUBLIC_KEY = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
});

after(async () => {
    restoreEnv('JWT_PUBLIC_KEY', previousPublicKey);
    await new Promise<void>(resolve => server.close(() => resolve()));
    await prisma.$disconnect();
});

test('GDPR endpoints reject missing and invalid Bearer tokens with 401 UNAUTHORIZED', async () => {
    for (const [method, path] of [
        ['POST', '/api/ats/gdpr/export'],
        ['GET', '/api/ats/gdpr/requests'],
    ] as const) {
        const missing = await request(path, { method });
        assert.equal(missing.status, 401);
        assert.equal(missing.body.error, 'UNAUTHORIZED');

        const invalid = await request(path, { method, token: 'not.a.valid.jwt' });
        assert.equal(invalid.status, 401);
        assert.equal(invalid.body.error, 'UNAUTHORIZED');
    }
});

test('POST /api/ats/gdpr/export returns complete self-only data, excludes private fields, and logs compliance records', async t => {
    const userA = randomUUID();
    const userB = randomUUID();
    const hrUser = randomUUID();
    const skillName = `gdpr-skill-${randomUUID()}`;
    const secretStoragePath = `${randomUUID()}-internal-secret.pdf`;

    const status = await prisma.applicationStatus.findUniqueOrThrow({ where: { name: 'Applied' } });
    const job = await prisma.job.create({
        data: {
            createdBy: hrUser,
            title: 'GDPR Compliance Engineer',
            location: 'Paris',
            employmentType: 'FULL_TIME',
            workArrangement: 'HYBRID',
            status: 'OPEN',
        },
    });

    const activeResumeA = await prisma.resume.create({
        data: {
            userId: userA,
            originalFilename: 'ada-cv.pdf',
            storagePath: secretStoragePath,
            mimeType: 'application/pdf',
            fileSize: 4096,
            fileHash: 'abc123hash',
            extraction: { create: { rawText: 'PRIVATE_EXTRACTED_TEXT', status: 'COMPLETED' } },
        },
    });
    await prisma.resume.create({
        data: {
            userId: userA,
            originalFilename: 'deleted-cv.pdf',
            storagePath: `${randomUUID()}-deleted.pdf`,
            mimeType: 'application/pdf',
            fileSize: 1024,
            deletedAt: new Date(),
        },
    });
    const resumeB = await prisma.resume.create({
        data: {
            userId: userB,
            originalFilename: 'other-user-cv.pdf',
            storagePath: `${randomUUID()}-other.pdf`,
            mimeType: 'application/pdf',
            fileSize: 2048,
        },
    });

    const skill = await prisma.skill.create({ data: { name: skillName } });
    const appA = await prisma.application.create({
        data: {
            jobId: job.id,
            userId: userA,
            resumeId: activeResumeA.id,
            statusId: status.id,
            coverLetter: 'Excited to join the team.',
            history: {
                create: {
                    toStatusId: status.id,
                    changedBy: hrUser,
                    comment: 'PRIVATE_HR_INTERNAL_COMMENT',
                },
            },
            aiAnalyses: {
                create: {
                    resumeId: activeResumeA.id,
                    summary: 'PRIVATE_AI_EVALUATION_SUMMARY',
                    matchScore: 91.5,
                    recommendation: 'STRONG_MATCH',
                    analysisStatus: 'COMPLETED',
                    skillMatches: {
                        create: { skillId: skill.id, matchType: 'EXACT', confidence: 0.98 },
                    },
                },
            },
        },
    });
    await prisma.application.create({
        data: {
            jobId: job.id,
            userId: userB,
            resumeId: resumeB.id,
            statusId: status.id,
            coverLetter: 'OTHER_USER_COVER_LETTER',
        },
    });

    await prisma.notification.create({
        data: {
            userId: userA,
            applicationId: appA.id,
            type: 'APPLICATION_RECEIVED',
            title: 'Application received',
            message: 'We received your application.',
        },
    });
    await prisma.notification.create({
        data: {
            userId: userB,
            type: 'RESUME_UPLOADED',
            title: 'OTHER_USER_NOTIFICATION',
            message: 'Other user message',
        },
    });
    await prisma.gdprRequest.create({
        data: {
            userId: userB,
            requestType: 'EXPORT',
            status: 'COMPLETED',
            completedAt: new Date(),
        },
    });

    t.after(async () => {
        await prisma.auditLog.deleteMany({ where: { userId: { in: [userA, userB, hrUser] } } });
        await prisma.gdprRequest.deleteMany({ where: { userId: { in: [userA, userB, hrUser] } } });
        await prisma.notification.deleteMany({ where: { userId: { in: [userA, userB, hrUser] } } });
        await prisma.job.delete({ where: { id: job.id } });
        await prisma.resume.deleteMany({ where: { userId: { in: [userA, userB, hrUser] } } });
        await prisma.skill.delete({ where: { id: skill.id } });
    });

    const tokenA = signToken(userA, 'ROLE_APPLICANT');
    const first = await request('/api/ats/gdpr/export', { method: 'POST', token: tokenA });

    assert.equal(first.status, 200);
    assert.match(first.headers.get('cache-control') ?? '', /no-store/);
    assert.equal(first.body.userId, userA);
    assert.equal(typeof first.body.exportedAt, 'string');
    assert.equal(first.body.request.requestType, 'EXPORT');
    assert.equal(first.body.request.status, 'COMPLETED');
    assert.ok(first.body.request.completedAt);

    // Applications: own only, with job & status context
    assert.equal(first.body.applications.length, 1);
    assert.equal(first.body.applications[0].id, appA.id);
    assert.equal(first.body.applications[0].coverLetter, 'Excited to join the team.');
    assert.equal(first.body.applications[0].job.title, 'GDPR Compliance Engineer');
    assert.equal(first.body.applications[0].status.name, 'Applied');
    assert.equal(first.body.applications[0].aiAnalyses, undefined);
    assert.equal(first.body.applications[0].history, undefined);

    // Resumes: active metadata only, excluding storagePath & extraction
    assert.equal(first.body.resumes.length, 1);
    assert.equal(first.body.resumes[0].id, activeResumeA.id);
    assert.equal(first.body.resumes[0].originalFilename, 'ada-cv.pdf');
    assert.equal(first.body.resumes[0].fileHash, 'abc123hash');
    assert.equal(first.body.resumes[0].storagePath, undefined);
    assert.equal(first.body.resumes[0].extraction, undefined);

    // Notifications & GDPR requests: own only
    assert.equal(first.body.notifications.length, 1);
    assert.equal(first.body.notifications[0].title, 'Application received');
    assert.equal(first.body.gdprRequests.length, 1);
    assert.equal(first.body.gdprRequests[0].id, first.body.request.id);

    // Privacy check on full raw JSON payload
    for (const forbidden of [
        'storagePath',
        secretStoragePath,
        'aiAnalyses',
        'PRIVATE_AI_EVALUATION_SUMMARY',
        'PRIVATE_HR_INTERNAL_COMMENT',
        'PRIVATE_EXTRACTED_TEXT',
        'OTHER_USER_COVER_LETTER',
        'OTHER_USER_NOTIFICATION',
        'deleted-cv.pdf',
        userB,
    ]) {
        assert.equal(first.raw.includes(forbidden), false, `Export leaked forbidden content: ${forbidden}`);
    }

    // Persisted GdprRequest and AuditLog (and no ActivityEvent leak into HR feed)
    const persistedRequest = await prisma.gdprRequest.findUniqueOrThrow({ where: { id: first.body.request.id } });
    assert.equal(persistedRequest.userId, userA);
    assert.equal(persistedRequest.requestType, 'EXPORT');
    assert.equal(persistedRequest.status, 'COMPLETED');
    assert.ok(persistedRequest.completedAt);

    const auditEntry = await prisma.auditLog.findFirstOrThrow({
        where: { userId: userA, action: 'gdpr.export', entityType: 'gdpr_request', entityId: persistedRequest.id },
    });
    assert.ok(auditEntry);

    const leakedActivity = await prisma.activityEvent.count({
        where: { userId: userA, eventType: 'gdpr.export' },
    });
    assert.equal(leakedActivity, 0);

    // ?download=1 sets Content-Disposition attachment header and appends a second request
    const download = await request('/api/ats/gdpr/export?download=1', { method: 'POST', token: tokenA });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition') ?? '', /attachment; filename="ats-gdpr-export\.json"/);
    assert.equal(download.body.gdprRequests.length, 2);
    assert.equal(download.body.gdprRequests[0].id, download.body.request.id);

    // GET /api/ats/gdpr/requests returns paginated self-only history even if another userId is supplied
    const historyPage1 = await request(`/api/ats/gdpr/requests?page=1&limit=1&userId=${userB}`, { token: tokenA });
    assert.equal(historyPage1.status, 200);
    assert.match(historyPage1.headers.get('cache-control') ?? '', /no-store/);
    assert.equal(historyPage1.body.total, 2);
    assert.equal(historyPage1.body.page, 1);
    assert.equal(historyPage1.body.limit, 1);
    assert.equal(historyPage1.body.totalPages, 2);
    assert.equal(historyPage1.body.items.length, 1);
    assert.equal(historyPage1.body.items[0].id, download.body.request.id);

    // Invalid pagination returns 400 VALIDATION_FAILED
    const badPage = await request('/api/ats/gdpr/requests?page=0', { token: tokenA });
    assert.equal(badPage.status, 400);
    assert.equal(badPage.body.error, 'VALIDATION_FAILED');

    // HR user export is strictly self-scoped (never leaks applicant records)
    const hrToken = signToken(hrUser, 'ROLE_HR');
    const hrExport = await request('/api/ats/gdpr/export', { method: 'POST', token: hrToken });
    assert.equal(hrExport.status, 200);
    assert.equal(hrExport.body.applications.length, 0);
    assert.equal(hrExport.body.resumes.length, 0);
    assert.equal(hrExport.body.notifications.length, 0);
    assert.equal(hrExport.body.gdprRequests.length, 1);
    assert.equal(hrExport.raw.includes(userA), false);
    assert.equal(hrExport.raw.includes(userB), false);
});

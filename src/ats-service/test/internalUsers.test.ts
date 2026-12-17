import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, after, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { prisma } from '../src/prisma.js';
import { deleteInternalUser } from '../src/routes/internalUsers.js';
import { closeWebSocket, initWebSocket } from '../src/websocket/index.js';
import type { ApplicationDeletedPayload } from '../src/websocket/types.js';

function restoreEnv(key: string, previous: string | undefined) {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
}

const app = express();
app.delete('/internal/users/:userId', deleteInternalUser);
app.use(errorHandler);
const server = createServer(app);
const secret = randomUUID();
const previousSecret = process.env.INTERNAL_API_SECRET;
let url: string;

before(async () => {
    process.env.INTERNAL_API_SECRET = secret;
    initWebSocket(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
});

after(async () => {
    restoreEnv('INTERNAL_API_SECRET', previousSecret);
    await closeWebSocket();
    await prisma.$disconnect();
});

async function remove(id: string, key?: string) {
    const response = await fetch(url + '/internal/users/' + id, {
        method: 'DELETE',
        headers: key ? { 'X-Internal-Secret': key } : {},
    });
    return { status: response.status, body: await response.json() };
}

test('rejects absent, incorrect and unconfigured credentials before validation', async () => {
    for (const key of [undefined, 'short', randomUUID()]) {
        const result = await remove('invalid', key);
        assert.equal(result.status, 403);
        assert.equal(result.body.error, 'FORBIDDEN');
    }
    delete process.env.INTERNAL_API_SECRET;
    try {
        assert.equal((await remove('invalid', secret)).status, 403);
    } finally {
        process.env.INTERNAL_API_SECRET = secret;
    }
    const invalid = await remove('invalid', secret);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error, 'VALIDATION_FAILED');
});

test('HR deletion preserves jobs and applicant history, then applicant cleanup cascades and is repeatable', {
    timeout: 20000,
}, async t => {
    const hr = randomUUID();
    const userId = randomUUID();
    const other = randomUUID();
    const skillName = randomUUID();
    const root = await mkdtemp(join(tmpdir(), 'ats-cleanup-'));
    const previousUploadDir = process.env.RESUME_UPLOAD_DIR;
    t.after(async () => {
        restoreEnv('RESUME_UPLOAD_DIR', previousUploadDir);
        await rm(root, { recursive: true, force: true });
    });
    process.env.RESUME_UPLOAD_DIR = root;
    await mkdir(join(root, 'avatars'));
    await writeFile(join(root, 'avatars', userId), 'avatar');
    const status = await prisma.applicationStatus.findUniqueOrThrow({ where: { name: 'Applied' } });
    const job = await prisma.job.create({ data: {
        createdBy: hr, title: 'Test',
        recruiters: { create: [{ userId: hr }, { userId: other, assignedBy: hr }] },
    } });
    for (const storagePath of ['active.pdf', 'old.pdf', 'missing.pdf']) {
        await prisma.resume.create({ data: {
            userId, storagePath, originalFilename: storagePath, fileSize: 1, mimeType: 'application/pdf',
            deletedAt: storagePath === 'old.pdf' ? new Date() : null,
            extraction: { create: { rawText: userId } },
        } });
        if (storagePath !== 'missing.pdf') await writeFile(join(root, storagePath), 'x');
    }
    const application = await prisma.application.create({ data: {
        jobId: job.id, userId, statusId: status.id,
        history: { create: { changedBy: hr, toStatusId: status.id } },
        notifications: { create: { userId: other, title: 'Test', type: 'NEW_APPLICANT' } },
        aiAnalyses: { create: { skillMatches: { create: {
            matchType: 'EXACT', skill: { create: { name: skillName } },
        } } } },
    }, include: { aiAnalyses: true } });
    await prisma.notification.create({ data: { userId, title: 'Test', type: 'RESUME_UPLOADED' } });
    await prisma.gdprRequest.create({ data: { userId, requestType: 'DELETE' } });
    const audit = await prisma.auditLog.create({ data: { userId: hr, action: 'test' } });
    const event = await prisma.activityEvent.create({ data: { userId: hr, eventType: 'test' } });

    t.after(async () => {
        await prisma.job.delete({ where: { id: job.id } });
        await prisma.skill.delete({ where: { name: skillName } });
        await prisma.auditLog.delete({ where: { id: audit.id } });
        await prisma.activityEvent.delete({ where: { id: event.id } });
    });

    const result = await remove(hr, secret);
    assert.equal(result.status, 200);
    assert.equal(result.body.deleted.jobRecruiters, 1);
    assert.equal((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).createdBy, hr);
    assert.deepEqual(await prisma.jobRecruiter.findMany({
        where: { jobId: job.id }, select: { userId: true, assignedBy: true },
    }), [{ userId: other, assignedBy: null }]);
    const where = { applicationId: application.id };
    assert.equal((await prisma.applicationStatusHistory.findFirstOrThrow({ where })).changedBy, null);
    assert.equal((await prisma.auditLog.findUniqueOrThrow({ where: { id: audit.id } })).userId, null);
    assert.equal((await prisma.activityEvent.findUniqueOrThrow({ where: { id: event.id } })).userId, null);

    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const previousPublicKey = process.env.JWT_PUBLIC_KEY;
    t.after(() => restoreEnv('JWT_PUBLIC_KEY', previousPublicKey));
    process.env.JWT_PUBLIC_KEY = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    const token = jwt.sign({ sub: userId, role: 'ROLE_APPLICANT', email: 'a@example.org' },
        keys.privateKey, { algorithm: 'RS256', expiresIn: '1h' });
    const staffToken = jwt.sign({ sub: other, role: 'ROLE_HR', email: 'hr@example.org' },
        keys.privateKey, { algorithm: 'RS256', expiresIn: '1h' });
    const socket = io(url, { path: '/api/ats/ws', auth: { token }, reconnection: false });
    const staffSocket = io(url, { path: '/api/ats/ws', auth: { token: staffToken }, reconnection: false });
    t.after(() => {
        socket.close();
        staffSocket.close();
    });
    await Promise.all([socket, staffSocket].map(client => new Promise<void>((resolve, reject) => {
        client.once('connect', resolve);
        client.once('connect_error', reject);
    })));
    const disconnected = new Promise<string>(resolve => socket.once('disconnect', resolve));
    const appDeleted = new Promise<ApplicationDeletedPayload>(resolve => staffSocket.once('application:deleted', resolve));
    const first = await remove(userId.toUpperCase(), secret);
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.deleted, {
        applications: 1, resumes: 3, notifications: 1, jobRecruiters: 0, gdprRequests: 1,
    });
    assert.equal(await disconnected, 'io server disconnect');
    const deletedEvent = await appDeleted;
    assert.equal(deletedEvent.applicationId, application.id);
    assert.equal(deletedEvent.jobId, job.id);
    assert.equal(deletedEvent.userId, userId.toLowerCase());
    assert.equal(typeof deletedEvent.deletedAt, 'string');
    assert.deepEqual(await readdir(root), ['avatars']);
    assert.deepEqual(await readdir(join(root, 'avatars')), []);
    assert.equal(await prisma.applicationStatusHistory.count({ where }), 0);
    assert.equal(await prisma.notification.count({ where }), 0);
    assert.equal(await prisma.aiAnalysis.count({ where }), 0);
    assert.equal(await prisma.aiSkillMatch.count({ where: { aiAnalysisId: application.aiAnalyses[0].id } }), 0);
    assert.equal(await prisma.resumeExtraction.count({ where: { rawText: userId } }), 0);
    const second = await remove(userId, secret);
    assert.equal(second.status, 200);
    assert.deepEqual(second.body.deleted, {
        applications: 0, resumes: 0, notifications: 0, jobRecruiters: 0, gdprRequests: 0,
    });
});

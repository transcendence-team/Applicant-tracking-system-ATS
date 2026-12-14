import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test, type TestContext } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { applicationsRouter } from '../src/routes/applications.js';
import { jobsRouter } from '../src/routes/jobs.js';
import { prisma } from '../src/prisma.js';
import type { Prisma } from '../src/generated/prisma/client.js';

const app = express();
app.use('/api/ats/jobs', jobsRouter);
app.use('/api/ats/applications', applicationsRouter);
const userId = '11111111-1111-4111-8111-111111111111';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const token = (role: string) => jwt.sign({ sub: userId, role }, keys.privateKey, { algorithm: 'RS256' });
const previousKey = process.env.JWT_PUBLIC_KEY;
let server: ReturnType<typeof app.listen>;
let base: string;

before(async () => {
    process.env.JWT_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address === 'object');
    base = `http://127.0.0.1:${address.port}/api/ats`;
});

after(async () => {
    if (previousKey === undefined) delete process.env.JWT_PUBLIC_KEY;
    else process.env.JWT_PUBLIC_KEY = previousKey;
    if (server?.listening) await new Promise<void>((resolve, reject) =>
        server.close(error => error ? reject(error) : resolve()),
    );
});

function get(path: string, authorization?: string) {
    return fetch(base + path, { headers: authorization ? { Authorization: `Bearer ${authorization}` } : {} });
}

function mockQueries(t: TestContext, model: 'job' | 'application', queries: object) {
    const original = prisma[model];
    const transaction = prisma.$transaction;
    Reflect.set(prisma, model, queries);
    Reflect.set(prisma, '$transaction', (operations: Promise<unknown>[]) => Promise.all(operations));
    t.after(() => {
        Reflect.set(prisma, model, original);
        Reflect.set(prisma, '$transaction', transaction);
    });
}

test('job filters apply to results and total while retaining public visibility', async t => {
    const find = t.mock.fn(async (_args: Prisma.JobFindManyArgs) => [{ id: 12 }]);
    const count = t.mock.fn(async (_args: Prisma.JobCountArgs) => 7);
    mockQueries(t, 'job', { findMany: find, count });
    const path = '/jobs?skillId=3&location=Casa&employmentType=FULL_TIME&status=CLOSED&dateFrom=2026-06-01&dateTo=2026-06-30&page=2&limit=1';
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: [{ id: 12 }], total: 7, totalPages: 7, page: 2, limit: 1 });
    const where = {
        status: 'OPEN',
        skills: { some: { skillId: 3 } },
        location: { contains: 'Casa', mode: 'insensitive' },
        employmentType: 'FULL_TIME',
        createdAt: { gte: new Date('2026-06-01'), lt: new Date('2026-07-01') },
        AND: { status: 'CLOSED' },
    };
    assert.deepEqual(find.mock.calls[0].arguments[0], { where, skip: 1, take: 1, orderBy: { id: 'desc' } });
    assert.deepEqual(count.mock.calls[0].arguments[0], { where });

    const staff = await get(path, token('ROLE_HR'));
    assert.equal(staff.status, 200);
    await staff.json();
    const { status, ...staffWhere } = where;
    assert.deepEqual(count.mock.calls[1].arguments[0], { where: staffWhere });
});

test('application filters use related jobs and retain applicant scope and statusId', async t => {
    const find = t.mock.fn(async (_args: Prisma.ApplicationFindManyArgs) => []);
    const count = t.mock.fn(async (_args: Prisma.ApplicationCountArgs) => 0);
    mockQueries(t, 'application', { findMany: find, count });
    const response = await get(
        '/applications?jobId=4&statusId=2&status=Screening&skillId=3&location=Casa&employmentType=CONTRACT&dateTo=2026-06-30T15:00:00Z',
        token('ROLE_APPLICANT'),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: [], total: 0, totalPages: 0, page: 1, limit: 20 });
    const expected = {
        userId,
        jobId: 4,
        statusId: 2,
        status: { is: { name: { equals: 'Screening', mode: 'insensitive' } } },
        job: { is: {
            skills: { some: { skillId: 3 } },
            location: { contains: 'Casa', mode: 'insensitive' },
            employmentType: 'CONTRACT',
        } },
        appliedAt: { gte: undefined, lte: new Date('2026-06-30T15:00:00Z') },
    };
    assert.deepEqual(count.mock.calls[0].arguments[0], { where: expected });
    assert.deepEqual(find.mock.calls[0].arguments[0]?.where, expected);
});

test('search rejects malformed filters and unauthenticated application requests', async () => {
    for (const path of [
        '/jobs?status=UNKNOWN',
        '/jobs?sortBy=secret', '/jobs?order=bad', '/jobs?salaryMin=-1', '/jobs?salaryMin=2&salaryMax=1',
        '/jobs?workArrangement=unknown', '/jobs?q=', '/applications?sortBy=salaryMin',
        '/jobs?skillId=0',
        '/jobs?employmentType=UNKNOWN',
        '/jobs?location=a&location=b',
        '/jobs?dateFrom=2026-02-30',
        '/jobs?dateFrom=2026-07-01&dateTo=2026-06-30',
        '/applications?status=',
        '/applications?dateTo=yesterday',
    ]) {
        const response = await get(path, token('ROLE_APPLICANT'));
        assert.equal(response.status, 400, path);
        assert.equal((await response.json()).error, 'VALIDATION_FAILED');
    }
    const response = await get('/applications?skillId=3');
    assert.equal(response.status, 401);
    await response.json();
});

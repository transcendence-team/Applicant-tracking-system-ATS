import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { metricsHandler, metricsMiddleware } from '../src/metrics.js';

describe('ATS Prometheus metrics (/metrics)', () => {
    let server: Server;
    let baseUrl: string;

    before(async () => {
        const app = express();
        app.use(metricsMiddleware);
        app.get('/api/ats/health', (_req, res) => {
            res.json({ status: 'ok' });
        });
        app.get('/metrics', metricsHandler);

        server = createServer(app);
        await new Promise<void>(resolve => {
            server.listen(0, '127.0.0.1', () => resolve());
        });
        const { port } = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close(err => (err ? reject(err) : resolve()));
        });
    });

    it('records HTTP request counters and exposes Prometheus metrics text', async () => {
        const healthRes = await fetch(`${baseUrl}/api/ats/health`);
        assert.equal(healthRes.status, 200);

        const metricsRes = await fetch(`${baseUrl}/metrics`);
        assert.equal(metricsRes.status, 200);
        const contentType = metricsRes.headers.get('content-type') ?? '';
        assert.match(contentType, /text\/plain/);

        const body = await metricsRes.text();
        assert.match(body, /ats_http_requests_total\{method="GET",route="\/api\/ats\/health",status_code="200"\}\s+1/);
        assert.match(body, /ats_http_request_duration_seconds_count/);
        assert.match(body, /ats_websocket_connections_active/);
    });
});

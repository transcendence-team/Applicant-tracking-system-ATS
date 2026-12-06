import type { Request, RequestHandler, Response } from 'express';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export const metricsRegistry = new Registry();

collectDefaultMetrics({ register: metricsRegistry });

export const httpRequestsTotal = new Counter({
    name: 'ats_http_requests_total',
    help: 'Total HTTP requests processed by ats-api',
    labelNames: ['method', 'route', 'status_code'] as const,
    registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new Histogram({
    name: 'ats_http_request_duration_seconds',
    help: 'HTTP request latency in seconds for ats-api',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [metricsRegistry],
});

export const websocketConnectionsActive = new Gauge({
    name: 'ats_websocket_connections_active',
    help: 'Number of active Socket.io client connections on /api/ats/ws',
    registers: [metricsRegistry],
});

export const websocketEventsTotal = new Counter({
    name: 'ats_websocket_events_total',
    help: 'Total Socket.io events emitted by ats-api',
    labelNames: ['event'] as const,
    registers: [metricsRegistry],
});

/**
 * Resolves a low-cardinality route label from an Express request so dynamic IDs
 * do not explode Prometheus series cardinality.
 */
function resolveRouteLabel(req: Request): string {
    if (req.route?.path) {
        const routePath = typeof req.route.path === 'string' ? req.route.path : String(req.route.path);
        return `${req.baseUrl}${routePath}`;
    }
    return 'unmatched';
}

/**
 * Express middleware recording HTTP request counts and response durations.
 */
export const metricsMiddleware: RequestHandler = (req, res, next) => {
    if (req.path === '/metrics') {
        next();
        return;
    }

    const start = process.hrtime.bigint();
    res.on('finish', () => {
        const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
        const labels = {
            method: req.method,
            route: resolveRouteLabel(req),
            status_code: String(res.statusCode),
        };
        httpRequestsTotal.inc(labels);
        httpRequestDurationSeconds.observe(labels, durationSeconds);
    });

    next();
};

/**
 * Express route handler exposing Prometheus-formatted metrics at GET /metrics.
 */
export async function metricsHandler(_req: Request, res: Response): Promise<void> {
    res.setHeader('Content-Type', metricsRegistry.contentType);
    res.send(await metricsRegistry.metrics());
}

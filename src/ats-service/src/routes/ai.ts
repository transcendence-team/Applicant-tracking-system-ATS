import { pipeline } from 'node:stream/promises';
import { Router, type RequestHandler } from 'express';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { parseRequiredText, requireStaffUser } from '../utils/validation.js';

// Each route gets a separate per-user quota in the single ATS process.
export function aiRateLimit(): RequestHandler {
    const windows = new Map<string, { count: number; reset: number }>();
    setInterval(() => {
        const now = Date.now();
        for (const [key, value] of windows) if (value.reset <= now) windows.delete(key);
    }, 60_000).unref();

    return (req: AuthRequest, res, next) => {
        const key = req.user?.sub.toLowerCase() ?? req.ip ?? 'unknown';
        const now = Date.now();
        let window = windows.get(key);
        if (!window || window.reset <= now) {
            window = { count: 0, reset: now + 60_000 };
            windows.set(key, window);
        }
        if (++window.count > 10) {
            res.set('Retry-After', String(Math.ceil((window.reset - now) / 1000)));
            return next(new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Try again after the current minute.'));
        }
        next();
    };
}

const requireStaff: RequestHandler = (req: AuthRequest, _res, next) => {
    requireStaffUser(req);
    next();
};

export const aiRouter = Router();
aiRouter.post('/stream', verifyToken, requireStaff, aiRateLimit(), async (req, res) => {
    const prompt = parseRequiredText(req.body?.prompt, 'prompt', 4000);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    const upstream = await fetch(new URL('/generate/stream', process.env.AI_WORKER_URL ?? 'http://ai-worker:8000'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal,
    }).catch(() => null);
    if (controller.signal.aborted) return;
    if (!upstream?.ok || !upstream.body || !upstream.headers.get('content-type')?.startsWith('text/event-stream')) {
        await upstream?.body?.cancel();
        if (upstream?.status === 429) {
            res.set('Retry-After', '60');
            throw new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'AI provider is busy. Try again later.');
        }
        throw new ApiError(502, 'AI_UNAVAILABLE', 'AI generation is unavailable.');
    }
    res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    await pipeline(upstream.body, res, { signal }).catch(() => {
        if (!controller.signal.aborted && !res.writableEnded) {
            res.write('data: {"error":"AI_STREAM_FAILED"}\n\n');
            res.end();
        }
    });
});

aiRouter.use(createErrorHandler({ passThroughUnknown: true }));

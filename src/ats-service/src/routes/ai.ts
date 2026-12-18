import { pipeline } from 'node:stream/promises';
import { Router, type RequestHandler, type Response } from 'express';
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

const CURRENT_JOB_LIMITS = {
    title: 250, description: 8000, location: 250, employmentType: 50,
    workArrangement: 50, salaryMin: 32, salaryMax: 32, deadline: 64,
} as const;

function cleanSkillList(raw: unknown, max: number): string[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
        const text = typeof item === 'string' ? item.replace(/\0/g, '').trim().slice(0, 100) : '';
        if (text && !seen.has(text.toLowerCase())) {
            seen.add(text.toLowerCase());
            out.push(text);
            if (out.length >= max) break;
        }
    }
    return out;
}

function cleanCurrentJob(raw: unknown): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const input = raw as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, limit] of Object.entries(CURRENT_JOB_LIMITS)) {
        const val = typeof input[key] === 'number' ? String(input[key]) : input[key];
        if (typeof val === 'string') {
            const text = val.replace(/\0/g, '').trim().slice(0, limit);
            if (text) out[key] = text;
        }
    }
    const skills = cleanSkillList(input.skills, 50);
    if (skills.length) out.skills = skills;
    return Object.keys(out).length ? out : null;
}

async function proxyAiStream(res: Response, path: string, payload: Record<string, unknown>) {
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    const upstream = await fetch(new URL(path, process.env.AI_WORKER_URL ?? 'http://ai-worker:8000'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
    }).catch(() => null);
    if (controller.signal.aborted) return;
    if (!upstream?.ok || !upstream.body || !upstream.headers.get('content-type')?.startsWith('text/event-stream')) {
        await upstream?.body?.cancel();
        if (upstream?.status === 429) {
            res.set('Retry-After', upstream.headers.get('retry-after') ?? '60');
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
}

const assistantRateLimit = aiRateLimit();

export const aiRouter = Router();

aiRouter.post('/stream', verifyToken, requireStaff, assistantRateLimit, async (req, res) => {
    const prompt = parseRequiredText(req.body?.prompt, 'prompt', 4000);
    await proxyAiStream(res, '/generate/stream', { prompt });
});

aiRouter.post('/job-draft/stream', verifyToken, requireStaff, assistantRateLimit, async (req, res) => {
    const prompt = parseRequiredText(req.body?.prompt, 'prompt', 4000);
    await proxyAiStream(res, '/generate/job-draft/stream', {
        prompt,
        current_job: cleanCurrentJob(req.body?.currentJob),
        available_skills: cleanSkillList(req.body?.availableSkills, 200),
    });
});

aiRouter.use(createErrorHandler({ passThroughUnknown: true }));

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

function sanitizeOptionalString(value: unknown, maxLen: number): string | undefined {
    if (typeof value !== 'string') return undefined;
    const cleaned = value.replace(/\0/g, '').trim();
    return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function sanitizeSkillNames(value: unknown, maxItems: number): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of value) {
        const cleaned = sanitizeOptionalString(item, 100);
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(cleaned);
        if (result.length >= maxItems) break;
    }
    return result;
}

function sanitizeCurrentJob(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};
    const stringFields: Array<[string, number]> = [
        ['title', 250],
        ['description', 8000],
        ['location', 250],
        ['employmentType', 50],
        ['workArrangement', 50],
        ['salaryMin', 32],
        ['salaryMax', 32],
        ['deadline', 64],
    ];
    for (const [key, maxLen] of stringFields) {
        if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) {
            sanitized[key] = String(raw[key]);
        } else {
            const text = sanitizeOptionalString(raw[key], maxLen);
            if (text) sanitized[key] = text;
        }
    }
    const skills = sanitizeSkillNames(raw.skills, 50);
    if (skills.length > 0) sanitized.skills = skills;
    return Object.keys(sanitized).length > 0 ? sanitized : null;
}

async function proxyAiStream(res: Response, upstreamPath: string, payload: Record<string, unknown>): Promise<void> {
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    const upstream = await fetch(new URL(upstreamPath, process.env.AI_WORKER_URL ?? 'http://ai-worker:8000'), {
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
    const currentJob = sanitizeCurrentJob(req.body?.currentJob);
    const availableSkills = sanitizeSkillNames(req.body?.availableSkills, 200);
    await proxyAiStream(res, '/generate/job-draft/stream', {
        prompt,
        current_job: currentJob,
        available_skills: availableSkills,
    });
});

aiRouter.use(createErrorHandler({ passThroughUnknown: true }));

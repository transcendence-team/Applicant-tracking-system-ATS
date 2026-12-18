import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from '../middleware/errorHandler.js';
import { cleanupUser } from '../userCleanup.js';
import { UUID_REGEX } from '../utils/validation.js';

export const deleteInternalUser: RequestHandler<{ userId: string }> = async (req, res) => {
    const expected = Buffer.from(process.env.INTERNAL_API_SECRET ?? '');
    const supplied = Buffer.from(req.header('X-Internal-Secret') ?? '');
    if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        throw new ApiError(403, 'FORBIDDEN', 'Invalid internal credentials.');
    }

    const { userId } = req.params;
    if (!UUID_REGEX.test(userId)) {
        throw new ApiError(400, 'VALIDATION_FAILED', 'userId must be a valid UUID.');
    }
    res.json({ deleted: await cleanupUser(userId) });
};

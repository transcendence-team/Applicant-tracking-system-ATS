import { Router } from 'express';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { searchDateRange } from '../searchFilters.js';
import { parsePagination, parseRequiredText, UUID_REGEX, validationError } from '../utils/validation.js';

export const auditLogsRouter = Router();
auditLogsRouter.get('/', verifyToken, async (req: AuthRequest, res) => {
    if (req.user!.role !== 'ROLE_ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Admin access required.');
    const { page, limit } = parsePagination(req.query);
    const { userId, entityType, action } = req.query;
    if (userId !== undefined && (typeof userId !== 'string' || !UUID_REGEX.test(userId))) {
        validationError('userId must be a UUID.');
    }
    const where = {
        userId,
        entityType: entityType === undefined ? undefined : parseRequiredText(entityType, 'entityType', 100),
        action: action === undefined ? undefined : parseRequiredText(action, 'action', 100),
        createdAt: searchDateRange(req.query),
    };
    const [items, total] = await prisma.$transaction([
        prisma.auditLog.findMany({
            where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit,
        }),
        prisma.auditLog.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

auditLogsRouter.use(createErrorHandler({ passThroughUnknown: true }));

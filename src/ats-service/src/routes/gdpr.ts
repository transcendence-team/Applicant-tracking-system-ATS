import { Router } from 'express';
import { createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { parsePagination } from '../utils/validation.js';

const gdprRequestSelect = {
    id: true,
    requestType: true,
    status: true,
    requestedAt: true,
    completedAt: true,
} as const;

export const gdprRouter = Router();
gdprRouter.use(verifyToken);

gdprRouter.post('/export', async (req: AuthRequest, res) => {
    const userId = req.user!.sub;
    const now = new Date();
    const ipAddress = req.ip ? req.ip.slice(0, 45) : null;
    const userAgent = req.get('user-agent') ?? null;

    const payload = await prisma.$transaction(async tx => {
        const request = await tx.gdprRequest.create({
            data: {
                userId,
                requestType: 'EXPORT',
                status: 'COMPLETED',
                requestedAt: now,
                completedAt: now,
            },
            select: gdprRequestSelect,
        });

        // Strictly allowlisted personal records: omit private HR AI analyses, internal comments, and storagePath.
        const applications = await tx.application.findMany({
            where: { userId },
            orderBy: [{ appliedAt: 'desc' }, { id: 'desc' }],
            select: {
                id: true,
                jobId: true,
                resumeId: true,
                coverLetter: true,
                appliedAt: true,
                updatedAt: true,
                status: { select: { id: true, name: true, isTerminal: true } },
                job: {
                    select: {
                        id: true,
                        title: true,
                        location: true,
                        employmentType: true,
                        workArrangement: true,
                        status: true,
                    },
                },
            },
        });

        const resumes = await tx.resume.findMany({
            where: { userId, deletedAt: null },
            orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
            select: {
                id: true,
                originalFilename: true,
                mimeType: true,
                fileSize: true,
                fileHash: true,
                uploadedAt: true,
            },
        });

        const notifications = await tx.notification.findMany({
            where: { userId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {
                id: true,
                applicationId: true,
                type: true,
                title: true,
                message: true,
                isRead: true,
                createdAt: true,
                readAt: true,
            },
        });

        const gdprRequests = await tx.gdprRequest.findMany({
            where: { userId },
            orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
            select: gdprRequestSelect,
        });

        await tx.auditLog.create({
            data: {
                userId,
                action: 'gdpr.export',
                entityType: 'gdpr_request',
                entityId: request.id,
                newValues: {
                    requestType: request.requestType,
                    status: request.status,
                    counts: {
                        applications: applications.length,
                        resumes: resumes.length,
                        notifications: notifications.length,
                        gdprRequests: gdprRequests.length,
                    },
                },
                ipAddress,
                userAgent,
            },
        });

        return {
            exportedAt: now.toISOString(),
            userId,
            request,
            applications,
            resumes,
            notifications,
            gdprRequests,
        };
    }, { isolationLevel: 'RepeatableRead' });

    res.set('Cache-Control', 'private, no-store');
    if (req.query.download === '1') {
        res.set('Content-Disposition', 'attachment; filename="ats-gdpr-export.json"');
    }
    res.json(payload);
});

gdprRouter.get('/requests', async (req: AuthRequest, res) => {
    const userId = req.user!.sub;
    const { page, limit } = parsePagination(req.query);
    const where = { userId };

    const [items, total] = await prisma.$transaction([
        prisma.gdprRequest.findMany({
            where,
            orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
            select: gdprRequestSelect,
        }),
        prisma.gdprRequest.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });

    res.set('Cache-Control', 'private, no-store');
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

gdprRouter.use(createErrorHandler({ passThroughUnknown: true }));

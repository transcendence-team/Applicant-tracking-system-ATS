import type { Prisma } from './generated/prisma/client.js';

interface Activity {
    userId: string;
    action: string;
    entityType: 'job' | 'application' | 'resume' | 'avatar';
    entityId?: number;
    jobId?: number;
    oldValues?: Prisma.InputJsonObject;
    newValues?: Prisma.InputJsonObject;
    metadata?: Prisma.InputJsonObject;
}

export async function recordActivity(tx: Prisma.TransactionClient, activity: Activity) {
    const { userId, action, entityType, entityId, jobId, oldValues, newValues, metadata } = activity;
    await tx.auditLog.create({ data: { userId, action, entityType, entityId, oldValues, newValues } });
    await tx.activityEvent.create({
        data: { userId, eventType: action, entityType, entityId, metadata: { ...metadata, ...(jobId === undefined ? {} : { jobId }) } },
    });
}

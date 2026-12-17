import { basename, join } from 'node:path';
import { unlink } from 'node:fs/promises';
import { prisma } from './prisma.js';
import { getWebSocketServer } from './websocket/index.js';
import { userRoom } from './websocket/handlers.js';

async function unlinkIfPresent(path: string) {
    try {
        await unlink(path);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
}

export async function cleanupUser(userId: string) {
    const where = { userId };
    const { files, deleted } = await prisma.$transaction(async tx => {
        // Include soft-deleted resumes. Uploads store a generated filename only.
        const files = await tx.resume.findMany({ where, select: { storagePath: true } });
        for (const { storagePath } of files) {
            if (!storagePath || basename(storagePath) !== storagePath || ['.', '..'].includes(storagePath)) {
                throw new Error('Invalid resume storage path');
            }
        }

        // Application and resume dependents cascade. Jobs must survive their creator.
        const deleted = {
            applications: (await tx.application.deleteMany({ where })).count,
            resumes: (await tx.resume.deleteMany({ where })).count,
            notifications: (await tx.notification.deleteMany({ where })).count,
            jobRecruiters: (await tx.jobRecruiter.deleteMany({ where })).count,
            gdprRequests: (await tx.gdprRequest.deleteMany({ where })).count,
        };
        await tx.jobRecruiter.updateMany({ where: { assignedBy: userId }, data: { assignedBy: null } });
        await tx.applicationStatusHistory.updateMany({ where: { changedBy: userId }, data: { changedBy: null } });
        await tx.auditLog.updateMany({ where, data: { userId: null } });
        await tx.activityEvent.updateMany({ where, data: { userId: null } });
        return { files, deleted };
    }, { isolationLevel: 'RepeatableRead' });

    getWebSocketServer()?.in(userRoom(userId)).disconnectSockets(true);
    const root = process.env.RESUME_UPLOAD_DIR ?? 'uploads';
    await Promise.all([
        ...files.map(file => unlinkIfPresent(join(root, file.storagePath))),
        unlinkIfPresent(join(root, 'avatars', userId.toLowerCase())),
    ]);
    return deleted;
}

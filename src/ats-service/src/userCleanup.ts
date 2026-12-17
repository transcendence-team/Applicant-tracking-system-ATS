import { basename, join } from 'node:path';
import { unlink } from 'node:fs/promises';
import { prisma } from './prisma.js';
import { cleanupDeletedUserSockets } from './websocket/events.js';

async function unlinkIfPresent(path: string) {
    try {
        await unlink(path);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT') {
            console.error('User file cleanup failed:', code);
        }
    }
}

export async function cleanupUser(userId: string) {
    const where = { userId };
    const { applications, files, deleted } = await prisma.$transaction(async tx => {
        // Include soft-deleted resumes. Uploads store a generated filename only.
        const files = await tx.resume.findMany({ where, select: { storagePath: true } });
        for (const { storagePath } of files) {
            if (!storagePath || basename(storagePath) !== storagePath || ['.', '..'].includes(storagePath)) {
                throw new Error('Invalid resume storage path');
            }
        }
        const applications = await tx.application.findMany({ where, select: { id: true, jobId: true } });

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
        return { applications, files, deleted };
    }, { isolationLevel: 'RepeatableRead' });

    cleanupDeletedUserSockets(userId, applications);
    const root = process.env.RESUME_UPLOAD_DIR ?? 'uploads';
    await Promise.all([
        ...files.map(file => unlinkIfPresent(join(root, file.storagePath))),
        unlinkIfPresent(join(root, 'avatars', userId.toLowerCase())),
    ]);
    return deleted;
}

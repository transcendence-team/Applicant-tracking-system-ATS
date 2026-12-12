import { JobStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import type { AuthRequest } from '../middleware/verifyToken.js';
import { isStaffUser } from './validation.js';

export function jobNotFound(): never {
    throw new ApiError(404, 'JOB_NOT_FOUND', 'Job not found.');
}

export function visibleJobs(req: AuthRequest): Prisma.JobWhereInput {
    return isStaffUser(req.user) ? {} : { status: JobStatus.OPEN };
}

export async function lockManagedJob(tx: Prisma.TransactionClient, jobId: number) {
    // Serialize job relationship changes with other writers, including job deletion.
    await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR UPDATE`;
    const job = await tx.job.findUnique({ where: { id: jobId } });
    if (!job) jobNotFound();
    return job;
}

export const jobErrorHandler = createErrorHandler({
    notFound: { code: 'JOB_NOT_FOUND', message: 'Job not found.' },
    writeConflict: { code: 'JOB_CONFLICT', message: 'The job changed concurrently or has related records.' },
    passThroughUnknown: true,
});

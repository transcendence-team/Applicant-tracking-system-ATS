import { Router } from 'express';
import { recordActivity } from '../activity.js';
import { ApiError, createErrorHandler } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { prisma } from '../prisma.js';
import { jobErrorHandler, jobNotFound, lockManagedJob, visibleJobs } from '../utils/jobHelpers.js';
import {
    MAX_INT,
    isPositiveInt,
    optionalToken,
    parsePagination,
    parseRequiredText,
    parseQueryPositiveInt,
    requireStaffUser,
    validationError,
} from '../utils/validation.js';

function parseSkillLinkFields(body: Record<string, unknown>) {
    const { isRequired, importance } = body;
    if (isRequired !== undefined && typeof isRequired !== 'boolean') {
        validationError('isRequired must be boolean.');
    }
    if (importance !== undefined && importance !== null &&
        (typeof importance !== 'number' || !Number.isInteger(importance) || importance < 0 || importance > MAX_INT)) {
        validationError('importance must be null or a non-negative integer.');
    }
    return { isRequired, importance };
}

function skillSnapshot(link: { skillId: number; isRequired: boolean; importance: number | null }) {
    return { skillId: link.skillId, isRequired: link.isRequired, importance: link.importance };
}

export const skillsRouter = Router();

skillsRouter.get('/', verifyToken, async (req, res) => {
    const { page, limit } = parsePagination(req.query);
    const [items, total] = await prisma.$transaction([
        prisma.skill.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
        prisma.skill.count(),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

skillsRouter.post('/', verifyToken, async (req, res) => {
    const user = requireStaffUser(req);
    const name = parseRequiredText(req.body?.name, 'name', 100);
    const skill = await prisma.$transaction(async tx => {
        // Serialize case variants without changing existing catalog rows or their unique constraint.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(lower(${name})))`;
        const existing = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM skills WHERE lower(name) = lower(${name}) LIMIT 1`;
        if (existing.length) {
            throw new ApiError(409, 'SKILL_EXISTS', 'Skill already exists.');
        }
        const created = await tx.skill.create({ data: { name } });
        await recordActivity(tx, {
            userId: user.sub, entityType: 'skill', entityId: created.id, action: 'SKILL_CREATED', newValues: { name },
        });
        return created;
    });
    res.status(201).json(skill);
});

skillsRouter.use(createErrorHandler({
    uniqueConflict: { code: 'SKILL_EXISTS', message: 'Skill already exists.' },
    notFound: { code: 'SKILL_NOT_FOUND', message: 'Skill not found.' },
    passThroughUnknown: true,
}));

export const jobSkillsRouter = Router({ mergeParams: true });

jobSkillsRouter.get('/', optionalToken, async (req: AuthRequest, res) => {
    const id = parseQueryPositiveInt(req.params.id, 'id');
    const job = await prisma.job.findFirst({
        where: { id, ...visibleJobs(req) },
        select: { skills: { include: { skill: true }, orderBy: { skillId: 'asc' } } },
    });
    if (!job) jobNotFound();
    res.json(job.skills);
});

jobSkillsRouter.post('/', verifyToken, async (req: AuthRequest, res) => {
    const user = requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const { skillId } = req.body ?? {};
    if (!isPositiveInt(skillId)) {
        validationError('skillId must be a positive integer.');
    }
    const data = parseSkillLinkFields(req.body);
    const link = await prisma.$transaction(async tx => {
        await lockManagedJob(tx, jobId);
        if (!await tx.skill.findUnique({ where: { id: skillId } })) {
            throw new ApiError(404, 'SKILL_NOT_FOUND', 'Skill not found.');
        }
        const where = { jobId_skillId: { jobId, skillId } };
        if (await tx.jobSkill.findUnique({ where })) {
            throw new ApiError(409, 'JOB_SKILL_EXISTS', 'This skill is already attached to the job.');
        }
        const created = await tx.jobSkill.create({ data: { jobId, skillId, ...data }, include: { skill: true } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_ADDED', entityType: 'job', entityId: jobId, jobId,
            newValues: skillSnapshot(created),
        });
        return created;
    });
    res.status(201).json(link);
});

jobSkillsRouter.patch('/:skillId', verifyToken, async (req: AuthRequest, res) => {
    const user = requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const skillId = parseQueryPositiveInt(req.params.skillId, 'skillId');
    const data = parseSkillLinkFields(req.body ?? {});
    if (data.isRequired === undefined && data.importance === undefined) {
        validationError('Provide isRequired or importance.');
    }
    const link = await prisma.$transaction(async tx => {
        await lockManagedJob(tx, jobId);
        const where = { jobId_skillId: { jobId, skillId } };
        const current = await tx.jobSkill.findUnique({ where, include: { skill: true } });
        if (!current) throw new ApiError(404, 'JOB_SKILL_NOT_FOUND', 'Job skill not found.');
        if ((data.isRequired === undefined || data.isRequired === current.isRequired) &&
            (data.importance === undefined || data.importance === current.importance)) return current;
        const updated = await tx.jobSkill.update({ where, data, include: { skill: true } });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_UPDATED', entityType: 'job', entityId: jobId, jobId,
            oldValues: skillSnapshot(current), newValues: skillSnapshot(updated),
        });
        return updated;
    });
    res.json(link);
});

jobSkillsRouter.delete('/:skillId', verifyToken, async (req: AuthRequest, res) => {
    const user = requireStaffUser(req);
    const jobId = parseQueryPositiveInt(req.params.id, 'id');
    const skillId = parseQueryPositiveInt(req.params.skillId, 'skillId');
    await prisma.$transaction(async tx => {
        await lockManagedJob(tx, jobId);
        const where = { jobId_skillId: { jobId, skillId } };
        const current = await tx.jobSkill.findUnique({ where });
        if (!current) throw new ApiError(404, 'JOB_SKILL_NOT_FOUND', 'Job skill not found.');
        await tx.jobSkill.delete({ where });
        await recordActivity(tx, {
            userId: user.sub, action: 'JOB_SKILL_REMOVED', entityType: 'job', entityId: jobId, jobId,
            oldValues: skillSnapshot(current),
        });
    });
    res.status(204).end();
});

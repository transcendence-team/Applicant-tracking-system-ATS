import { recordActivity } from './activity.js';
import { resolve } from 'node:path';
import { Recommendation, SkillMatchType } from './generated/prisma/enums.js';
import type { Prisma, Resume } from './generated/prisma/client.js';
import { prisma } from './prisma.js';
import { emitAiAnalysisEvent, publishNotifications } from './websocket/events.js';

type AnalysisJob = Prisma.JobGetPayload<{
    include: { skills: { include: { skill: true } }; recruiters: true };
}>;

function enumMember<T extends string>(values: Record<string, T>, value: unknown): value is T {
    return Object.values(values).some(member => member === value);
}

function validText(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0 && !value.includes('\0');
}

function record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid worker response');
    return value as Record<string, unknown>;
}

function parseResult(value: unknown, applicationId: number, resumeId: number) {
    const body = record(value);
    const { summary, match_score, recommendation, skills } = record(body.evaluation);
    if (body.status !== 'COMPLETED' || body.application_id !== applicationId || body.resume_id !== resumeId ||
        !validText(body.extracted_text) || !validText(summary) ||
        typeof match_score !== 'number' || !Number.isFinite(match_score) || match_score < 0 || match_score > 100 ||
        !enumMember(Recommendation, recommendation) || !Array.isArray(skills)) {
        throw new Error('Invalid worker response');
    }
    const matches = new Map<string, SkillMatchType>();
    for (const entry of skills) {
        const { skill_name, match_type } = record(entry);
        if (!validText(skill_name) || !enumMember(SkillMatchType, match_type)) throw new Error('Invalid skill match');
        matches.set(skill_name.trim().toLowerCase(), match_type);
    }
    return { rawText: body.extracted_text, summary, matchScore: match_score, recommendation, matches };
}

export async function analyzeApplication(
    analysisId: number,
    applicationId: number,
    job: AnalysisJob,
    resume: Resume,
    requestedBy: string | null = null,
) {
    const event = { analysisId, applicationId, jobId: job.id };
    const claimed = await prisma.aiAnalysis.updateMany({
        where: { id: analysisId, analysisStatus: 'PENDING' },
        data: { analysisStatus: 'PROCESSING' },
    });
    if (claimed.count === 0) return;

    let completed;
    try {
        await prisma.resumeExtraction.updateMany({
            where: { resumeId: resume.id, status: { in: ['PENDING', 'FAILED'] } },
            data: { status: 'PROCESSING' },
        });
        emitAiAnalysisEvent('ai:analysis_started', { ...event, status: 'PROCESSING', timestamp: new Date().toISOString() });

        const response = await fetch(new URL('/parse', process.env.AI_WORKER_URL ?? 'http://ai-worker:8000'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(180_000),
            body: JSON.stringify({
                application_id: applicationId,
                resume_id: resume.id,
                file_path: resolve(process.env.RESUME_UPLOAD_DIR ?? 'uploads', resume.storagePath),
                job_id: job.id,
                job_title: job.title,
                job_description: job.description ?? '',
                required_skills: job.skills.map(({ skill }) => skill.name),
            }),
        });
        if (!response.ok) {
            await response.body?.cancel();
            throw new Error(`Worker returned HTTP ${response.status}`);
        }
        const result = parseResult(await response.json(), applicationId, resume.id);
        const completedAt = new Date();
        completed = await prisma.$transaction(async tx => {
            await tx.resumeExtraction.upsert({
                where: { resumeId: resume.id },
                create: { resumeId: resume.id, rawText: result.rawText, status: 'COMPLETED', extractedAt: completedAt },
                update: { rawText: result.rawText, status: 'COMPLETED', extractedAt: completedAt },
            });
            const analysis = await tx.aiAnalysis.update({
                where: { id: analysisId },
                data: {
                    analysisStatus: 'COMPLETED',
                    completedAt,
                    summary: result.summary,
                    matchScore: result.matchScore,
                    recommendation: result.recommendation,
                    skillMatches: {
                        create: job.skills.flatMap(({ skill }) => {
                            const matchType = result.matches.get(skill.name.trim().toLowerCase());
                            return matchType ? [{ skillId: skill.id, matchType }] : [];
                        }),
                    },
                },
                include: { skillMatches: { include: { skill: true } } },
            });
            await recordActivity(tx, {
                userId: requestedBy, entityType: 'application', entityId: applicationId, jobId: job.id,
                action: 'AI_ANALYSIS_COMPLETED', metadata: { analysisId },
            });
            const recipients = new Set([
                job.createdBy,
                ...(requestedBy ? [requestedBy] : []),
                ...job.recruiters.map(({ userId }) => userId),
            ]);
            const notifications = await tx.notification.createManyAndReturn({
                data: [...recipients].map(userId => ({
                    userId,
                    applicationId,
                    type: 'AI_ANALYSIS_READY',
                    title: 'AI analysis ready',
                    message: `Resume analysis is ready for ${job.title}.`,
                })),
            });
            return { analysis, notifications };
        });
    } catch (error) {
        console.error('AI analysis failed:', analysisId, error instanceof Error ? error.name : 'UnknownError');
        await prisma.$transaction([
            prisma.aiAnalysis.update({ where: { id: analysisId }, data: { analysisStatus: 'FAILED', completedAt: new Date() } }),
            prisma.resumeExtraction.updateMany({
                where: { resumeId: resume.id, status: 'PROCESSING' },
                data: { status: 'FAILED' },
            }),
        ]);
        emitAiAnalysisEvent('ai:analysis_failed', {
            ...event, status: 'FAILED', error: 'Resume analysis failed.', timestamp: new Date().toISOString(),
        });
        return;
    }

    emitAiAnalysisEvent('ai:analysis_ready', {
        ...event,
        status: 'COMPLETED',
        matchScore: completed.analysis.matchScore?.toNumber(),
        recommendation: completed.analysis.recommendation,
        summary: completed.analysis.summary,
        skillMatches: completed.analysis.skillMatches.map(({ skill, matchType }) => ({
            skillId: skill.id,
            skillName: skill.name,
            matchType,
        })),
        timestamp: completed.analysis.completedAt!.toISOString(),
    });
    publishNotifications(completed.notifications);
}

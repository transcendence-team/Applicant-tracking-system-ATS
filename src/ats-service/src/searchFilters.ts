import { EmploymentType } from './generated/prisma/enums.js';
import type { Prisma } from './generated/prisma/client.js';

type Invalid = (message: string) => never;

export function jobSearchFilters(query: Record<string, unknown>, invalid: Invalid): Prisma.JobWhereInput {
    const { skillId, skill, location, employmentType } = query;
    const where: Prisma.JobWhereInput = {};
    if (skill !== undefined) where.skills = { some: { skill: { name: { equals: searchText(skill, 'skill', invalid), mode: 'insensitive' } } } };
    if (skillId !== undefined) {
        if (typeof skillId !== 'string' || !/^\d+$/.test(skillId) || Number(skillId) < 1 || Number(skillId) > 2_147_483_647) {
            invalid('skillId must be a positive integer up to 2147483647.');
        }
        where.skills = { some: { ...where.skills?.some, skillId: Number(skillId) } };
    }
    if (location !== undefined) {
        if (typeof location !== 'string' || !location.trim() || location.length > 250 || location.includes('\0')) {
            invalid('location must contain between 1 and 250 characters.');
        }
        where.location = { contains: location.trim().replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
    }
    if (employmentType !== undefined) {
        const match = Object.values(EmploymentType).find(option => option === employmentType);
        if (!match) invalid('Invalid employmentType.');
        where.employmentType = match;
    }
    return where;
}

function dateBound(value: unknown, field: string, invalid: Invalid) {
    if (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
        invalid(`${field} must be a date (YYYY-MM-DD) or an ISO 8601 timestamp with a timezone.`);
    }
    const date = new Date(value);
    const day = new Date(value.slice(0, 10));
    if (!Number.isFinite(date.getTime()) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) {
        invalid(`Invalid ${field}.`);
    }
    return { date, dateOnly: value.length === 10 };
}

export function searchDateRange(query: Record<string, unknown>, invalid: Invalid): Prisma.DateTimeFilter | undefined {
    const { dateFrom, dateTo } = query;
    if (dateFrom === undefined && dateTo === undefined) return undefined;

    const from = dateFrom === undefined ? undefined : dateBound(dateFrom, 'dateFrom', invalid).date;
    const to = dateTo === undefined ? undefined : dateBound(dateTo, 'dateTo', invalid);
    if (to?.dateOnly) to.date.setUTCDate(to.date.getUTCDate() + 1);
    if (from && to && (from > to.date || (to.dateOnly && from.getTime() === to.date.getTime()))) {
        invalid('dateFrom must not be after dateTo.');
    }
    return { gte: from, ...(to?.dateOnly ? { lt: to.date } : { lte: to?.date }) };
}

function searchText(value: unknown, field: string, invalid: Invalid) {
    if (typeof value !== 'string' || !value.trim() || value.length > 250 || value.includes('\0')) {
        invalid(`${field} must contain between 1 and 250 characters.`);
    }
    return value.trim();
}

export function keywordFilter(value: unknown, invalid: Invalid): Prisma.StringFilter | undefined {
    if (value === undefined) return undefined;
    return { contains: searchText(value, 'q', invalid).replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
}

export function searchOrder<T extends string>(
    query: Record<string, unknown>, fields: readonly T[], invalid: Invalid,
): { order: Prisma.SortOrder; field?: T } {
    const { sortBy, order = 'desc' } = query;
    if (order !== 'asc' && order !== 'desc') invalid('order must be asc or desc.');
    if (sortBy === undefined) return { order, field: undefined };
    const field = fields.find(option => option === sortBy);
    if (!field) invalid(`sortBy must be one of: ${fields.join(', ')}.`);
    return { order, field };
}

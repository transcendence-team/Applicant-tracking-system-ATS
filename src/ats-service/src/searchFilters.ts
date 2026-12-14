import { EmploymentType, WorkArrangement } from './generated/prisma/enums.js';
import type { Prisma } from './generated/prisma/client.js';
import { parseEnumValue, parseSalary, parseQueryPositiveInt, parseRequiredText, validationError } from './utils/validation.js';

export function searchOrder(query: Record<string, unknown>, fields: string[]) {
    if (query.sortBy === undefined && query.order === undefined) return { id: 'desc' as const };
    const key = parseEnumValue(query.sortBy ?? fields[0], fields, 'sortBy');
    const direction = parseEnumValue(query.order ?? 'desc', ['asc', 'desc'] as const, 'order');
    return [{ [key]: direction }, { id: direction }];
}

function salary(value: unknown, field: string) {
    if (value === undefined) return;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) validationError('Invalid ' + field);
    return parseSalary(Number(value), field);
}

export function jobSearchFilters(query: Record<string, unknown>): Prisma.JobWhereInput {
    const { skillId, location, employmentType } = query;
    const where: Prisma.JobWhereInput = {};
    if (skillId !== undefined) {
        where.skills = { some: { skillId: parseQueryPositiveInt(skillId, 'skillId') } };
    }
    if (location !== undefined) {
        where.location = { contains: parseRequiredText(location, 'location', 250), mode: 'insensitive' };
    }
    if (employmentType !== undefined) {
        where.employmentType = parseEnumValue(employmentType, Object.values(EmploymentType), 'employmentType');
    }
    if (query.q !== undefined) {
        const contains = parseRequiredText(query.q, 'q', 250).replace(/[\\%_]/g, '\\$&');
        where.OR = [{ title: { contains, mode: 'insensitive' } }, { description: { contains, mode: 'insensitive' } }];
    }
    if (query.workArrangement !== undefined) {
        where.workArrangement = parseEnumValue(query.workArrangement, Object.values(WorkArrangement), 'workArrangement');
    }
    const min = salary(query.salaryMin, 'salaryMin');
    const max = salary(query.salaryMax, 'salaryMax');
    if (min !== undefined && max !== undefined && min > max) validationError('Invalid salary range.');
    if (min !== undefined) where.salaryMin = { gte: min };
    if (max !== undefined) where.salaryMax = { lte: max };
    return where;
}

function dateBound(value: unknown, field: string) {
    if (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
        validationError(`${field} must be a date (YYYY-MM-DD) or an ISO 8601 timestamp with a timezone.`);
    }
    const date = new Date(value);
    const day = new Date(value.slice(0, 10));
    if (!Number.isFinite(date.getTime()) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) {
        validationError(`Invalid ${field}.`);
    }
    return { date, dateOnly: value.length === 10 };
}

export function searchDateRange(query: Record<string, unknown>): Prisma.DateTimeFilter | undefined {
    const { dateFrom, dateTo } = query;
    if (dateFrom === undefined && dateTo === undefined) return undefined;

    const from = dateFrom === undefined ? undefined : dateBound(dateFrom, 'dateFrom').date;
    const to = dateTo === undefined ? undefined : dateBound(dateTo, 'dateTo');
    if (to?.dateOnly) to.date.setUTCDate(to.date.getUTCDate() + 1);
    if (from && to && (from > to.date || (to.dateOnly && from.getTime() === to.date.getTime()))) {
        validationError('dateFrom must not be after dateTo.');
    }
    return { gte: from, ...(to?.dateOnly ? { lt: to.date } : { lte: to?.date }) };
}

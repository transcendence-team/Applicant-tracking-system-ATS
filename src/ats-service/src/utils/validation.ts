import type { RequestHandler } from 'express';
import { ApiError } from '../middleware/errorHandler.js';
import { verifyToken, type AuthRequest } from '../middleware/verifyToken.js';
import { isStaffRole } from '../websocket/handlers.js';

export const MAX_INT = 2_147_483_647;
export const UUID_REGEX = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function validationError(message: string): never {
    throw new ApiError(400, 'VALIDATION_FAILED', message);
}

export function isPositiveInt(value: unknown, max = MAX_INT): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

export function parseQueryPositiveInt(value: unknown, field: string, max = MAX_INT): number {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
        validationError(`${field} must be a positive integer up to ${max}.`);
    }
    const number = Number(value);
    if (!isPositiveInt(number, max)) {
        validationError(`${field} must be a positive integer up to ${max}.`);
    }
    return number;
}

export function parsePositiveInt(value: unknown, field: string, max = MAX_INT): number {
    const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (!isPositiveInt(number, max)) {
        validationError(`${field} must be a positive integer up to ${max}.`);
    }
    return number;
}

export function parsePagination(query: Record<string, unknown>): { page: number; limit: number } {
    return {
        page: parseQueryPositiveInt(query.page ?? '1', 'page', 100_000),
        limit: parseQueryPositiveInt(query.limit ?? '20', 'limit', 100),
    };
}

export function parseRequiredText(value: unknown, field: string, max: number): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || value.includes('\0')) {
        validationError(`${field} must contain between 1 and ${max} characters.`);
    }
    return value.trim();
}

export function parseEnumValue<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
    const match = allowed.find(option => option === value);
    if (!match) validationError(`Invalid ${field}.`);
    return match;
}

export function parseSalary(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_INT) {
        validationError(`${field} must be an integer between 0 and ${MAX_INT}.`);
    }
    return value;
}

export function parseIsoTimestamp(value: unknown, field: string): Date {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        validationError(`${field} must be an ISO 8601 timestamp with a timezone.`);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) validationError(`Invalid ${field}.`);
    return date;
}

export function isStaffUser(user: AuthRequest['user']): user is NonNullable<AuthRequest['user']> {
    return !!user && UUID_REGEX.test(user.sub) && isStaffRole(user.role);
}

export function requireStaffUser(req: AuthRequest): NonNullable<AuthRequest['user']> {
    if (!isStaffUser(req.user)) {
        throw new ApiError(403, 'FORBIDDEN', 'HR or admin access is required.');
    }
    return req.user;
}

export const requireApplicant: RequestHandler = (req: AuthRequest, _res, next) => {
    if (req.user?.role !== 'ROLE_APPLICANT') {
        throw new ApiError(403, 'FORBIDDEN', 'Applicant access is required.');
    }
    next();
};

export const optionalToken: RequestHandler = (req, res, next) => {
    if (req.headers.authorization === undefined) next();
    else verifyToken(req, res, next);
};

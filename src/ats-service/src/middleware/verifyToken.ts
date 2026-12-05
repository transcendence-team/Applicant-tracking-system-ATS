import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export type UserRole = 'ROLE_APPLICANT' | 'ROLE_HR' | 'ROLE_ADMIN';

const VALID_ROLES = new Set<UserRole>(['ROLE_APPLICANT', 'ROLE_HR', 'ROLE_ADMIN']);

export interface JwtPayload {
    sub: string;
    email: string;
    role: UserRole;
    firstName?: string;
    lastName?: string;
    iat?: number;
    exp?: number;
}

// Extend the Express Request interface to include our decoded user payload
export interface AuthRequest extends Request {
    user?: JwtPayload;
}

/**
 * Extracts the raw JWT from a case-insensitive "Bearer <token>" header value.
 */
export function extractBearerToken(authHeader?: string): string | undefined {
    return /^Bearer (\S+)$/i.exec(authHeader ?? '')?.[1];
}

/**
 * Normalizes JWT_PUBLIC_KEY into PEM format so callers can supply either
 * raw Base64 DER (used in .env) or a full PEM block (used in tests/overrides).
 */
function resolvePublicKey(rawKey = process.env.JWT_PUBLIC_KEY): string {
    const trimmed = rawKey?.trim().replace(/\\n/g, '\n');
    if (!trimmed) {
        throw new Error('JWT_PUBLIC_KEY is not configured');
    }
    if (trimmed.includes('-----BEGIN PUBLIC KEY-----')) {
        return trimmed;
    }
    return `-----BEGIN PUBLIC KEY-----\n${trimmed}\n-----END PUBLIC KEY-----`;
}

/**
 * Verifies an RS256 JWT signature and ensures required identity claims (sub, role)
 * are present before HTTP handlers or WebSocket rooms trust the payload.
 */
export function verifyJwt(token: string): JwtPayload {
    const publicKey = resolvePublicKey();
    const decoded = jwt.verify(token, publicKey, { algorithms: ['RS256'] });

    if (typeof decoded !== 'object' || decoded === null) {
        throw new Error('Invalid token payload');
    }

    const payload = decoded as Partial<JwtPayload>;
    if (typeof payload.sub !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(payload.sub)) {
        throw new Error('Token missing subject');
    }
    if (!payload.role || !VALID_ROLES.has(payload.role)) {
        throw new Error('Token missing valid role');
    }

    return payload as JwtPayload;
}

/**
 * Express middleware that authenticates requests using an RS256 Bearer token
 * and attaches the decoded user claims to req.user.
 */
export const verifyToken = (req: AuthRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers['authorization']);

    if (!token) {
        res.status(401).json({
            error: 'UNAUTHORIZED',
            message: 'Access denied: No token provided',
        });
        return;
    }

    try {
        req.user = verifyJwt(token);
        next();
    } catch {
        res.status(401).json({
            error: 'UNAUTHORIZED',
            message: 'Invalid or expired token',
        });
    }
};

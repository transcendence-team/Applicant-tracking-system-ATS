import type { ErrorRequestHandler } from 'express';
import { Prisma } from '../generated/prisma/client.js';

export class ApiError extends Error {
    constructor(readonly status: number, readonly code: string, message: string) {
        super(message);
        this.name = 'ApiError';
    }
}

export interface ErrorHandlerOptions {
    uniqueConflict?: { code: string; message: string };
    notFound?: { code: string; message: string };
    writeConflict?: { code: string; message: string };
    passThroughUnknown?: boolean;
}

/**
 * Creates a standardized Express error handler that maps ApiError, Prisma known
 * errors, and body-parser errors into the universal { error, message } JSON format.
 */
export function createErrorHandler(options: ErrorHandlerOptions = {}): ErrorRequestHandler {
    const uniqueConflict = options.uniqueConflict ?? {
        code: 'CONFLICT',
        message: 'A conflicting record already exists.',
    };
    const notFound = options.notFound ?? {
        code: 'NOT_FOUND',
        message: 'Requested resource was not found.',
    };
    const writeConflict = options.writeConflict ?? {
        code: 'CONFLICT',
        message: 'The record changed concurrently or has related records.',
    };

    return (error, _req, res, next) => {
        if (res.headersSent) {
            next(error);
            return;
        }
        if (error instanceof ApiError) {
            res.status(error.status).json({ error: error.code, message: error.message });
            return;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2002') {
                res.status(409).json({ error: uniqueConflict.code, message: uniqueConflict.message });
                return;
            }
            if (error.code === 'P2025') {
                res.status(404).json({ error: notFound.code, message: notFound.message });
                return;
            }
            if (error.code === 'P2034' || error.code === 'P2003') {
                res.status(409).json({ error: writeConflict.code, message: writeConflict.message });
                return;
            }
        }
        if (error && typeof error === 'object' && 'type' in error) {
            const bodyError = error as { type?: string; status?: number };
            if (bodyError.type === 'entity.parse.failed' || bodyError.type === 'entity.too.large') {
                res.status(bodyError.status ?? 400).json({
                    error: 'INVALID_BODY',
                    message: bodyError.type === 'entity.too.large'
                        ? 'Request body is too large.'
                        : 'Request body must be valid JSON.',
                });
                return;
            }
        }
        if (options.passThroughUnknown) {
            next(error);
            return;
        }
        console.error('ATS request failed:', error);
        res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' });
    };
}

export const errorHandler = createErrorHandler();

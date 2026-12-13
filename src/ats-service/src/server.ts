import 'dotenv/config';
import { createServer } from 'node:http';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import cors from "cors";
import { verifyToken, AuthRequest } from './middleware/verifyToken.js';
import { jobsRouter, skillsRouter } from './jobs.js';
import { avatarsRouter } from './avatars.js';
import { analyticsRouter } from './analytics.js';
import { notificationsRouter } from './notifications.js';
import { applicationsRouter, resumesRouter } from './applications.js';
import { prisma } from './prisma.js';
import { metricsHandler, metricsMiddleware } from './metrics.js';
import { closeWebSocket, initWebSocket } from './websocket/index.js';
const app = express();

app.use(express.json());
app.use(metricsMiddleware);
const corsOrigin = process.env.CORS_ORIGIN;
app.use(cors({
    origin: !corsOrigin || corsOrigin === '*' ? true : corsOrigin.split(',').map(o => o.trim()),
    credentials: true,
}));
app.get('/metrics', metricsHandler);
app.use('/api/ats/jobs', jobsRouter);
app.use('/api/ats/skills', skillsRouter);
app.use('/api/ats/analytics', analyticsRouter);
app.use('/api/ats/resumes', resumesRouter);
app.use('/api/ats/avatars', avatarsRouter);
app.use('/api/ats/applications', applicationsRouter);
app.use('/api/ats/notifications', notificationsRouter);

app.get('/api/ats/statuses', async (_req, res) => {
    const statuses = await prisma.applicationStatus.findMany({
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    res.json(statuses);
});

// Public Route: Health Check
app.get('/api/ats/health', (req: Request, res: Response) => {
    res.json({ status: 'ATS Core API is running!' });
});

// Protected Route: Tests your JWT Middleware
app.get('/api/ats/protected-test', verifyToken, (req: AuthRequest, res: Response) => {
    res.json({ 
        message: 'Gateway passed! Token verified successfully.', 
        user_uuid: req.user?.sub,
        role: req.user?.role
    });
});

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
        res.status(error.status).json({ error: 'INVALID_BODY', message: error.type === 'entity.too.large'
            ? 'Request body is too large.'
            : 'Request body must be valid JSON.' });
        return;
    }
    console.error('ATS request failed:', error);
    res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' });
};

app.use(handleError);

const httpServer = createServer(app);
initWebSocket(httpServer);

const PORT = Number(process.env.PORT ?? 3000);
httpServer.listen(PORT, () => {
    console.log(`ATS Core API listening on port ${PORT}`);
});

/** Closes WebSocket connections and the HTTP server gracefully on termination signals. */
async function shutdown(): Promise<void> {
    await closeWebSocket();
    if (httpServer.listening) {
        await new Promise<void>(resolve => httpServer.close(() => resolve()));
    }
    process.exit(0);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());

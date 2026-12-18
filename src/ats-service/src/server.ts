import 'dotenv/config';
import { createServer } from 'node:http';
import express, { type Request, type Response } from 'express';
import cors from "cors";
import { errorHandler } from './middleware/errorHandler.js';
import { verifyToken, AuthRequest } from './middleware/verifyToken.js';
import { avatarsRouter } from './routes/avatars.js';
import { auditLogsRouter } from './routes/auditLogs.js';
import { aiRouter } from './routes/ai.js';
import { analyticsRouter, recentActivityRouter } from './routes/analytics.js';
import { applicationsRouter } from './routes/applications.js';
import { gdprRouter } from './routes/gdpr.js';
import { deleteInternalUser } from './routes/internalUsers.js';
import { jobsRouter } from './routes/jobs.js';
import { notificationsRouter } from './routes/notifications.js';
import { resumesRouter } from './routes/resumes.js';
import { skillsRouter } from './routes/skills.js';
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
app.delete('/internal/users/:userId', deleteInternalUser);
app.use('/api/ats/jobs', jobsRouter);
app.use('/api/ats/skills', skillsRouter);
app.use('/api/ats/audit-logs', auditLogsRouter);
app.use('/api/ats/ai', aiRouter);
app.use('/api/ats/analytics', analyticsRouter);
app.use('/api/ats/recent-activity', recentActivityRouter);
app.use('/api/ats/avatars', avatarsRouter);
app.use('/api/ats/resumes', resumesRouter);
app.use('/api/ats/applications', applicationsRouter);
app.use('/api/ats/notifications', notificationsRouter);
app.use('/api/ats/gdpr', gdprRouter);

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

app.use(errorHandler);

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

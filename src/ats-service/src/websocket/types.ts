import type { JwtPayload } from '../middleware/verifyToken.js';
import type {
    AnalysisStatus,
    JobStatus,
    NotificationType,
    Recommendation,
    SkillMatchType,
} from '../generated/prisma/enums.js';

/** Payload broadcast when a job posting is created, updated, or deleted. */
export interface JobEventPayload {
    jobId: number;
    title?: string;
    status?: JobStatus;
    createdBy?: string;
    updatedAt: string;
}

/** Payload broadcast when a candidate submits or withdraws an application. */
export interface ApplicationEventPayload {
    applicationId: number;
    jobId: number;
    userId: string;
    statusId: number;
    statusName?: string;
    version: number;
    timestamp: string;
}

/** Payload broadcast when HR moves an application card across Kanban columns. */
export interface ApplicationMovedPayload {
    applicationId: number;
    jobId: number;
    userId: string;
    fromStatusId: number | null;
    toStatusId: number;
    toStatusName?: string;
    version: number;
    changedBy: string;
    changedAt: string;
}

/** Payload broadcast when an application is removed (e.g., deleted user account cleanup). */
export interface ApplicationDeletedPayload {
    applicationId: number;
    jobId: number;
    userId: string;
    deletedAt: string;
}

/** Payload broadcast when AI resume parsing or evaluation changes state. */
export interface AiAnalysisEventPayload {
    applicationId: number;
    jobId: number;
    analysisId?: number;
    status: AnalysisStatus;
    matchScore?: number | null;
    recommendation?: Recommendation | null;
    summary?: string | null;
    skillMatches?: { skillId: number; skillName: string; matchType: SkillMatchType }[];
    error?: string;
    timestamp: string;
}

/** Payload pushed to a recipient's personal room when a new notification is saved. */
export interface NotificationPayload {
    id: number;
    userId: string;
    applicationId: number | null;
    type: NotificationType;
    title: string;
    message: string | null;
    isRead: boolean;
    createdAt: string;
}

/** Payload pushed so a user's open tabs sync notification read state. */
export interface NotificationReadPayload {
    notificationId?: number;
    all?: boolean;
    readAt: string;
}

/** Payload pushed so a user's open tabs sync notification deletion. */
export interface NotificationDeletedPayload {
    notificationId?: number;
    allRead?: boolean;
    deletedAt: string;
}

/** Acknowledgement returned when a client subscribes or unsubscribes from a job room. */
export interface SubscribeAck {
    ok: boolean;
    room?: string;
    error?: 'FORBIDDEN' | 'VALIDATION_FAILED';
    message?: string;
}

/** Events pushed from ats-api to connected Socket.io clients. */
export interface ServerToClientEvents {
    'job:created': (payload: JobEventPayload) => void;
    'job:updated': (payload: JobEventPayload) => void;
    'job:deleted': (payload: JobEventPayload) => void;
    'application:created': (payload: ApplicationEventPayload) => void;
    'application:moved': (payload: ApplicationMovedPayload) => void;
    'application:withdrawn': (payload: ApplicationEventPayload) => void;
    'application:deleted': (payload: ApplicationDeletedPayload) => void;
    'ai:analysis_started': (payload: AiAnalysisEventPayload) => void;
    'ai:analysis_ready': (payload: AiAnalysisEventPayload) => void;
    'ai:analysis_failed': (payload: AiAnalysisEventPayload) => void;
    'notification:new': (payload: NotificationPayload) => void;
    'notification:read': (payload: NotificationReadPayload) => void;
    'notification:deleted': (payload: NotificationDeletedPayload) => void;
}

/** Events sent by connected Socket.io clients to ats-api. */
export interface ClientToServerEvents {
    'job:subscribe': (jobId: number, callback?: (ack: SubscribeAck) => void) => void;
    'job:unsubscribe': (jobId: number, callback?: (ack: SubscribeAck) => void) => void;
}

/** Reserved for server-to-server events if a multi-node Socket.io adapter is added later. */
export type InterServerEvents = Record<string, never>;

/** Authenticated user metadata attached to each socket during handshake. */
export interface SocketData {
    user: JwtPayload;
}

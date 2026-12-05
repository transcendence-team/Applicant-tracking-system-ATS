"use client";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import { apiFetch, getToken } from "@/utils/api";
import { useAuth } from "@/hooks/useAuth";

export type JobStatus = "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
export type AnalysisStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
export type Recommendation = "STRONG_MATCH" | "MATCH" | "PARTIAL_MATCH" | "NO_MATCH";
export type SkillMatchType = "EXACT" | "RELATED" | "MISSING";
export type NotificationType =
	| "APPLICATION_RECEIVED"
	| "STATUS_CHANGED"
	| "NEW_APPLICANT"
	| "AI_ANALYSIS_READY"
	| "JOB_ASSIGNED";

export type JobEventPayload = {
	jobId: number;
	title?: string;
	status?: JobStatus;
	createdBy?: string;
	updatedAt: string;
};

export type ApplicationEventPayload = {
	applicationId: number;
	jobId: number;
	userId: string;
	statusId: number;
	statusName?: string;
	version: number;
	timestamp: string;
};

export type ApplicationMovedPayload = {
	applicationId: number;
	jobId: number;
	userId: string;
	fromStatusId: number | null;
	toStatusId: number;
	toStatusName?: string;
	version: number;
	changedBy: string;
	changedAt: string;
};

export type AiAnalysisEventPayload = {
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
};

export type NotificationPayload = {
	id: number;
	userId: string;
	applicationId: number | null;
	type: NotificationType;
	title: string;
	message: string | null;
	isRead: boolean;
	createdAt: string;
};

export type NotificationReadPayload = {
	notificationId?: number;
	all?: boolean;
	readAt: string;
};

export type SubscribeAck = {
	ok: boolean;
	room?: string;
	error?: "FORBIDDEN" | "VALIDATION_FAILED";
	message?: string;
};

export interface ServerToClientEvents {
	"job:created": (payload: JobEventPayload) => void;
	"job:updated": (payload: JobEventPayload) => void;
	"job:deleted": (payload: JobEventPayload) => void;
	"application:created": (payload: ApplicationEventPayload) => void;
	"application:moved": (payload: ApplicationMovedPayload) => void;
	"application:withdrawn": (payload: ApplicationEventPayload) => void;
	"ai:analysis_started": (payload: AiAnalysisEventPayload) => void;
	"ai:analysis_ready": (payload: AiAnalysisEventPayload) => void;
	"ai:analysis_failed": (payload: AiAnalysisEventPayload) => void;
	"notification:new": (payload: NotificationPayload) => void;
	"notification:read": (payload: NotificationReadPayload) => void;
}

export interface ClientToServerEvents {
	"job:subscribe": (jobId: number, callback?: (ack: SubscribeAck) => void) => void;
	"job:unsubscribe": (jobId: number, callback?: (ack: SubscribeAck) => void) => void;
}

type AtsClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

type ToastItem = {
	id: number;
	title: string;
	message: string | null;
};

type SocketContextValue = {
	connected: boolean;
	unreadCount: number;
	setUnreadCount: (updater: number | ((prev: number) => number)) => void;
	refreshUnreadCount: () => Promise<void>;
	onSocketEvent: <E extends keyof ServerToClientEvents>(
		event: E,
		handler: ServerToClientEvents[E]
	) => () => void;
	subscribeJob: (jobId: number) => Promise<SubscribeAck>;
	unsubscribeJob: (jobId: number) => Promise<SubscribeAck>;
};

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
	const { user } = useAuth();
	const [connected, setConnected] = useState(false);
	const [unreadCount, setUnreadCount] = useState(0);
	const [toasts, setToasts] = useState<ToastItem[]>([]);
	const socketRef = useRef<AtsClientSocket | null>(null);
	const listenersRef = useRef<Map<string, Set<(...args: never[]) => void>>>(new Map());
	const activeJobRoomsRef = useRef<Set<number>>(new Set());

	const refreshUnreadCount = useCallback(async () => {
		if (!getToken()) return;
		try {
			const data = await apiFetch<{ unreadCount: number }>("/api/ats/notifications?page=1&limit=1");
			setUnreadCount(data.unreadCount);
		} catch {
			// Ignore transient notification badge fetch errors
		}
	}, []);

	useEffect(() => {
		if (!user) return;
		let cancelled = false;

		apiFetch<{ unreadCount: number }>("/api/ats/notifications?page=1&limit=1")
			.then((data) => {
				if (!cancelled) setUnreadCount(data.unreadCount);
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [user]);

	useEffect(() => {
		const token = getToken();
		if (!user || !token) return;

		const socket: AtsClientSocket = io({
			path: "/api/ats/ws",
			auth: { token },
			transports: ["websocket", "polling"],
		});
		socketRef.current = socket;

		const dispatch = <E extends keyof ServerToClientEvents>(
			event: E,
			...args: Parameters<ServerToClientEvents[E]>
		) => {
			const set = listenersRef.current.get(event);
			if (!set) return;
			for (const fn of set) {
				(fn as unknown as (...a: Parameters<ServerToClientEvents[E]>) => void)(...args);
			}
		};

		socket.on("connect", () => {
			setConnected(true);
			for (const jobId of activeJobRoomsRef.current) {
				socket.emit("job:subscribe", jobId);
			}
		});

		socket.on("disconnect", () => {
			setConnected(false);
		});

		socket.on("connect_error", () => {
			setConnected(false);
		});

		const forwardedEvents: (keyof ServerToClientEvents)[] = [
			"job:created",
			"job:updated",
			"job:deleted",
			"application:created",
			"application:moved",
			"application:withdrawn",
			"ai:analysis_started",
			"ai:analysis_ready",
			"ai:analysis_failed",
		];

		for (const evt of forwardedEvents) {
			socket.on(evt, ((payload: never) => {
				dispatch(evt, payload);
			}) as never);
		}

		socket.on("notification:new", (payload) => {
			if (!payload.isRead) {
				setUnreadCount((prev) => prev + 1);
			}
			const toastId = payload.id || Date.now();
			setToasts((prev) => [...prev.slice(-3), { id: toastId, title: payload.title, message: payload.message }]);
			window.setTimeout(() => {
				setToasts((prev) => prev.filter((t) => t.id !== toastId));
			}, 5000);
			dispatch("notification:new", payload);
		});

		socket.on("notification:read", (payload) => {
			if (payload.all) {
				setUnreadCount(0);
			} else if (payload.notificationId !== undefined) {
				setUnreadCount((prev) => Math.max(0, prev - 1));
			}
			dispatch("notification:read", payload);
		});

		return () => {
			socket.disconnect();
			socketRef.current = null;
			setConnected(false);
		};
	}, [user]);

	const onSocketEvent = useCallback(
		<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]) => {
			let set = listenersRef.current.get(event);
			if (!set) {
				set = new Set();
				listenersRef.current.set(event, set);
			}
			const fn = handler as unknown as (...args: never[]) => void;
			set.add(fn);
			return () => {
				set?.delete(fn);
			};
		},
		[]
	);

	const subscribeJob = useCallback((jobId: number): Promise<SubscribeAck> => {
		activeJobRoomsRef.current.add(jobId);
		const socket = socketRef.current;
		if (!socket || !socket.connected) {
			return Promise.resolve({ ok: true, room: `job:${jobId}` });
		}
		return new Promise((resolve) => {
			socket.emit("job:subscribe", jobId, (ack) => resolve(ack));
		});
	}, []);

	const unsubscribeJob = useCallback((jobId: number): Promise<SubscribeAck> => {
		activeJobRoomsRef.current.delete(jobId);
		const socket = socketRef.current;
		if (!socket || !socket.connected) {
			return Promise.resolve({ ok: true, room: `job:${jobId}` });
		}
		return new Promise((resolve) => {
			socket.emit("job:unsubscribe", jobId, (ack) => resolve(ack));
		});
	}, []);

	return (
		<SocketContext.Provider
			value={{
				connected,
				unreadCount,
				setUnreadCount,
				refreshUnreadCount,
				onSocketEvent,
				subscribeJob,
				unsubscribeJob,
			}}
		>
			{children}
			{toasts.length > 0 && (
				<div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none">
					{toasts.map((toast) => (
						<div
							key={toast.id}
							className="pointer-events-auto rounded-[16px] bg-[#1A1A1A] text-white px-4 py-3 shadow-lg border border-white/10 flex items-start justify-between gap-3"
						>
							<div className="min-w-0">
								<p className="text-xs font-semibold uppercase tracking-wide text-emerald-400">
									Live update
								</p>
								<p className="text-sm font-semibold truncate">{toast.title}</p>
								{toast.message && (
									<p className="text-xs text-white/75 line-clamp-2">{toast.message}</p>
								)}
							</div>
							<button
								type="button"
								onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
								className="text-xs text-white/60 hover:text-white cursor-pointer"
								aria-label="Dismiss notification"
							>
								✕
							</button>
						</div>
					))}
				</div>
			)}
		</SocketContext.Provider>
	);
}

export function useSocket(): SocketContextValue {
	const ctx = useContext(SocketContext);
	if (!ctx) {
		throw new Error("useSocket must be used inside SocketProvider");
	}
	return ctx;
}

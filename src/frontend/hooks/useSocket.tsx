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
import { refreshAccessToken } from "@/utils/auth";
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
	| "JOB_ASSIGNED"
	| "JOB_CREATED"
	| "JOB_UPDATED"
	| "JOB_DELETED"
	| "RESUME_UPLOADED"
	| "RESUME_DELETED"
	| "APPLICATION_WITHDRAWN";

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

type ApplicationDeletedPayload = {
	applicationId: number;
	jobId: number;
	userId: string;
	deletedAt: string;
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

export type NotificationDeletedPayload = {
	notificationId?: number;
	allRead?: boolean;
	deletedAt: string;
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
	"application:deleted": (payload: ApplicationDeletedPayload) => void;
	"application:withdrawn": (payload: ApplicationEventPayload) => void;
	"ai:analysis_started": (payload: AiAnalysisEventPayload) => void;
	"ai:analysis_ready": (payload: AiAnalysisEventPayload) => void;
	"ai:analysis_failed": (payload: AiAnalysisEventPayload) => void;
	"notification:new": (payload: NotificationPayload) => void;
	"notification:read": (payload: NotificationReadPayload) => void;
	"notification:deleted": (payload: NotificationDeletedPayload) => void;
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
	const userId = user?.id ?? null;
	const userRole = user?.role ?? null;
	const [connected, setConnected] = useState(false);
	const [unreadCount, setUnreadCount] = useState(0);
	const [toasts, setToasts] = useState<ToastItem[]>([]);
	const socketRef = useRef<AtsClientSocket | null>(null);
	const listenersRef = useRef<Map<string, Set<(...args: never[]) => void>>>(new Map());
	const activeJobRoomsRef = useRef<Set<number>>(new Set());
	const toastTimersRef = useRef<Map<number, number>>(new Map());
	const toastSeqRef = useRef(0);

	const dismissToast = useCallback((id: number) => {
		const timer = toastTimersRef.current.get(id);
		if (timer !== undefined) {
			window.clearTimeout(timer);
			toastTimersRef.current.delete(id);
		}
		setToasts((prev) => prev.filter((t) => t.id !== id));
	}, []);

	useEffect(() => {
		const timers = toastTimersRef.current;
		return () => {
			for (const timer of timers.values()) {
				window.clearTimeout(timer);
			}
			timers.clear();
		};
	}, []);

	const refreshUnreadCount = useCallback(async () => {
		if (!userId) return;
		try {
			const data = await apiFetch<{ unreadCount: number }>("/api/ats/notifications?page=1&limit=1");
			setUnreadCount(data.unreadCount);
		} catch {
			// Ignore transient notification badge fetch errors
		}
	}, [userId]);

	useEffect(() => {
		if (!userId) return;
		let cancelled = false;

		apiFetch<{ unreadCount: number }>("/api/ats/notifications?page=1&limit=1")
			.then((data) => {
				if (!cancelled) setUnreadCount(data.unreadCount);
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [userId]);

	useEffect(() => {
		if (!userId) return;
		let cancelled = false;
		let socket: AtsClientSocket | null = null;
		let authRetryUsed = false;
		let hasConnectedOnce = false;

		const connect = async () => {
			const initialToken = getToken() ?? (await refreshAccessToken());
			if (cancelled || !initialToken) return;

			socket = io({
				path: "/api/ats/ws",
				auth: (cb) => {
					cb({ token: getToken() ?? "" });
				},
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
				authRetryUsed = false;
				setConnected(true);
				for (const jobId of activeJobRoomsRef.current) {
					socket?.emit("job:subscribe", jobId);
				}
				if (hasConnectedOnce) {
					void refreshUnreadCount();
				}
				hasConnectedOnce = true;
			});

			socket.on("disconnect", () => {
				setConnected(false);
			});

			socket.on("connect_error", (err) => {
				setConnected(false);
				if (cancelled || err.message !== "UNAUTHORIZED" || authRetryUsed) return;
				// A rejected handshake does not automatically reconnect. Retry once per connection.
				authRetryUsed = true;
				void refreshAccessToken().then((fresh) => {
					if (cancelled) return;
					if (fresh) socket?.connect();
					else socket?.disconnect();
				});
			});

			const forwardedEvents: (keyof ServerToClientEvents)[] = [
				"job:created",
				"job:updated",
				"job:deleted",
				"application:created",
				"application:moved",
				"application:withdrawn",
				"application:deleted",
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
				const toastId = ++toastSeqRef.current;
				setToasts((prev) => [...prev.slice(-3), { id: toastId, title: payload.title, message: payload.message }]);
				const timer = window.setTimeout(() => {
					dismissToast(toastId);
				}, 5000);
				toastTimersRef.current.set(toastId, timer);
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

			socket.on("notification:deleted", (payload) => {
				if (!payload.allRead) {
					void refreshUnreadCount();
				}
				dispatch("notification:deleted", payload);
			});
		};

		void connect();

		return () => {
			cancelled = true;
			if (socket) {
				socket.disconnect();
			}
			socketRef.current = null;
			setConnected(false);
		};
	}, [userId, userRole, refreshUnreadCount, dismissToast]);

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
							className="pointer-events-auto rounded-[16px] bg-primary-dark text-white px-4 py-3 shadow-lg border border-white/10 flex items-start justify-between gap-3"
						>
							<div className="min-w-0">
								<p className="text-xs font-semibold uppercase tracking-wide text-primary-light">
									Live update
								</p>
								<p className="text-sm font-semibold truncate">{toast.title}</p>
								{toast.message && (
									<p className="text-xs text-white/75 line-clamp-2">{toast.message}</p>
								)}
							</div>
							<button
								type="button"
								onClick={() => dismissToast(toast.id)}
								className="text-xs text-primary-light/80 hover:text-primary-light cursor-pointer"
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

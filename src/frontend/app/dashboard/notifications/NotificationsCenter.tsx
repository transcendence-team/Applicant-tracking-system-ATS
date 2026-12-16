"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type NotificationType } from "@/hooks/useSocket";
import { ApiError, apiFetch } from "@/utils/api";
import type { UserRole } from "@/utils/roles";

type NotificationItem = {
	id: number;
	userId: string;
	applicationId: number | null;
	type: NotificationType;
	title: string;
	message: string | null;
	isRead: boolean;
	createdAt: string;
};

type NotificationsResponse = {
	items: NotificationItem[];
	total: number;
	unreadCount: number;
	readCount?: number;
	page: number;
	limit: number;
	totalPages: number;
};

type FilterMode = "ALL" | "UNREAD";

const PAGE_LIMIT = 20;

function notificationTypeMeta(type: NotificationType): { label: string; badgeClass: string } {
	switch (type) {
		case "APPLICATION_RECEIVED":
			return { label: "Application received", badgeClass: "bg-blue-100 text-blue-800 border-blue-200" };
		case "STATUS_CHANGED":
			return { label: "Status updated", badgeClass: "bg-amber-100 text-amber-800 border-amber-200" };
		case "NEW_APPLICANT":
			return { label: "New applicant", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200" };
		case "AI_ANALYSIS_READY":
			return { label: "AI analysis", badgeClass: "bg-purple-100 text-purple-800 border-purple-200" };
		case "JOB_ASSIGNED":
			return { label: "Job assigned", badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200" };
		case "JOB_CREATED":
			return { label: "Job created", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200" };
		case "JOB_UPDATED":
			return { label: "Job updated", badgeClass: "bg-blue-100 text-blue-800 border-blue-200" };
		case "JOB_DELETED":
			return { label: "Job deleted", badgeClass: "bg-red-100 text-red-800 border-red-200" };
		case "RESUME_UPLOADED":
			return { label: "Resume uploaded", badgeClass: "bg-blue-100 text-blue-800 border-blue-200" };
		case "RESUME_DELETED":
			return { label: "Resume deleted", badgeClass: "bg-red-100 text-red-800 border-red-200" };
		case "APPLICATION_WITHDRAWN":
			return { label: "Application withdrawn", badgeClass: "bg-orange-100 text-orange-800 border-orange-200" };
	}
}

function notificationHref(notification: NotificationItem, role: UserRole): string | null {
	if (notification.applicationId !== null) {
		return role !== "ROLE_APPLICANT"
			? `/dashboard/applications?applicationId=${notification.applicationId}`
			: `/dashboard/myapplications?applicationId=${notification.applicationId}`;
	}
	if (notification.type.startsWith("JOB_") || notification.type === "JOB_ASSIGNED") {
		return role === "ROLE_ADMIN" ? "/dashboard/jobs" : "/dashboard";
	}
	if (notification.type.startsWith("RESUME_")) {
		return "/dashboard/profile";
	}
	return null;
}

export default function NotificationsCenter() {
	const { user, loading: authLoading } = useAuth();
	const { unreadCount, setUnreadCount, onSocketEvent } = useSocket();
	const [items, setItems] = useState<NotificationItem[]>([]);
	const [total, setTotal] = useState(0);
	const [readCount, setReadCount] = useState(0);
	const [page, setPage] = useState(1);
	const [filter, setFilter] = useState<FilterMode>("ALL");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [busyId, setBusyId] = useState<number | null>(null);
	const [busyAction, setBusyAction] = useState<"read-all" | "clear-read" | null>(null);
	const requestId = useRef(0);

	const loadNotifications = useCallback(async (showLoading = true) => {
		if (!user) return;
		const currentRequest = ++requestId.current;
		if (showLoading) setLoading(true);
		try {
			const query = new URLSearchParams({
				page: String(page),
				limit: String(PAGE_LIMIT),
			});
			if (filter === "UNREAD") query.set("isRead", "false");
			const data = await apiFetch<NotificationsResponse>(`/api/ats/notifications?${query}`);
			if (requestId.current !== currentRequest) return;
			if (page > Math.max(1, data.totalPages)) {
				setPage(Math.max(1, data.totalPages));
				return;
			}
			setItems(data.items);
			setTotal(data.total);
			setUnreadCount(data.unreadCount);
			setReadCount(
				typeof data.readCount === "number"
					? data.readCount
					: filter === "ALL"
						? Math.max(0, data.total - data.unreadCount)
						: 0
			);
			setError("");
		} catch (err) {
			if (requestId.current !== currentRequest) return;
			setError(err instanceof ApiError ? err.message : "Could not load notifications.");
		} finally {
			if (requestId.current === currentRequest) setLoading(false);
		}
	}, [filter, page, setUnreadCount, user]);

	useEffect(() => {
		if (authLoading || !user) return;
		let cancelled = false;
		void Promise.resolve().then(() => {
			if (!cancelled) return loadNotifications();
		});
		const requests = requestId;
		return () => {
			cancelled = true;
			requests.current++;
		};
	}, [authLoading, loadNotifications, user]);

	useEffect(() => {
		const offNew = onSocketEvent("notification:new", () => void loadNotifications(false));
		const offRead = onSocketEvent("notification:read", () => void loadNotifications(false));
		const offDeleted = onSocketEvent("notification:deleted", () => void loadNotifications(false));
		return () => {
			offNew();
			offRead();
			offDeleted();
		};
	}, [loadNotifications, onSocketEvent]);

	async function handleMarkRead(id: number) {
		setBusyId(id);
		try {
			await apiFetch<NotificationItem>(`/api/ats/notifications/${id}/read`, { method: "PATCH" });
			await loadNotifications(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not mark notification as read.");
		} finally {
			setBusyId(null);
		}
	}

	async function handleMarkAllRead() {
		setBusyAction("read-all");
		try {
			await apiFetch("/api/ats/notifications/read-all", { method: "PATCH" });
			await loadNotifications(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not mark all notifications as read.");
		} finally {
			setBusyAction(null);
		}
	}

	async function handleDelete(id: number) {
		setBusyId(id);
		try {
			await apiFetch(`/api/ats/notifications/${id}`, { method: "DELETE" });
			await loadNotifications(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not delete notification.");
		} finally {
			setBusyId(null);
		}
	}

	async function handleClearRead() {
		setBusyAction("clear-read");
		try {
			await apiFetch("/api/ats/notifications/read", { method: "DELETE" });
			await loadNotifications(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not clear read notifications.");
		} finally {
			setBusyAction(null);
		}
	}

	const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
	const isLoading = loading || authLoading;
	const buttonClass =
		"px-3.5 py-2 rounded-[10px] text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer";

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Notifications"
				subtitle={
					unreadCount > 0
						? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`
						: "All caught up"
				}
				action={
					<div className="flex flex-wrap gap-2">
						<button
							type="button"
							onClick={() => void handleMarkAllRead()}
							disabled={busyAction !== null || unreadCount === 0}
							className={`${buttonClass} bg-[#1A1A1A] text-white hover:bg-black`}
						>
							{busyAction === "read-all" ? "Marking..." : "Mark all as read"}
						</button>
						<button
							type="button"
							onClick={() => void handleClearRead()}
							disabled={busyAction !== null || readCount === 0}
							className={`${buttonClass} border border-[#E5E5E5] bg-white text-[#1A1A1A] hover:bg-[#F5F5F5]`}
						>
							{busyAction === "clear-read" ? "Clearing..." : "Clear read"}
						</button>
					</div>
				}
			/>

			<div className="flex flex-wrap items-center justify-between gap-3 mb-5">
				<div className="inline-flex rounded-[14px] bg-white p-1 border border-[#E5E5E5]">
					{(["ALL", "UNREAD"] as const).map((mode) => (
						<button
							key={mode}
							type="button"
							onClick={() => {
								setFilter(mode);
								setPage(1);
							}}
							aria-pressed={filter === mode}
							className={`px-4 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
								filter === mode
									? "bg-[#1A1A1A] text-white"
									: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
							}`}
						>
							{mode === "ALL" ? "All" : `Unread (${unreadCount})`}
						</button>
					))}
				</div>

				{totalPages > 1 && (
					<div className="flex items-center gap-2 text-xs">
						<button
							type="button"
							disabled={page <= 1 || isLoading}
							onClick={() => setPage((current) => Math.max(1, current - 1))}
							className={`${buttonClass} border border-[#E5E5E5] bg-white`}
						>
							← Previous
						</button>
						<span className="text-[#1A1A1A]/70 font-medium">
							Page {page} of {totalPages}
						</span>
						<button
							type="button"
							disabled={page >= totalPages || isLoading}
							onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
							className={`${buttonClass} border border-[#E5E5E5] bg-white`}
						>
							Next →
						</button>
					</div>
				)}
			</div>

			{error && (
				<div role="alert" className="mb-4 px-4 py-3 rounded-[14px] bg-red-50 text-red-700 border border-red-200 text-sm">
					{error}
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{isLoading ? (
					<p className="text-sm text-[#1A1A1A]/70">Loading notifications...</p>
				) : items.length === 0 ? (
					<div className="bg-white rounded-[24px] p-10 text-center border border-[#EDEDED]">
						<h2 className="text-lg font-semibold text-[#1A1A1A]">
							{filter === "UNREAD" ? "No unread notifications" : "No notifications yet"}
						</h2>
						<p className="text-sm text-[#1A1A1A]/60 mt-1">
							Updates about jobs, applications, resumes, and AI evaluations will appear here.
						</p>
					</div>
				) : (
					<div className="space-y-3">
						{items.map((notification) => {
							const meta = notificationTypeMeta(notification.type);
							const href = notificationHref(notification, user?.role ?? "ROLE_APPLICANT");
							const busy = busyId !== null || busyAction !== null;

							return (
								<article
									key={notification.id}
									className={`rounded-[20px] p-5 border transition-colors flex flex-wrap items-start justify-between gap-4 ${
										notification.isRead
											? "bg-white border-[#EDEDED]"
											: "bg-white border-[#1A1A1A]/25 shadow-sm"
									}`}
								>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											{!notification.isRead && (
												<span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" aria-label="Unread" />
											)}
											<span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
												{meta.label}
											</span>
											<time className="text-xs text-[#1A1A1A]/50" dateTime={notification.createdAt}>
												{new Date(notification.createdAt).toLocaleString()}
											</time>
										</div>
										<h2 className="text-sm font-bold text-[#1A1A1A] mt-2">{notification.title}</h2>
										{notification.message && (
											<p className="text-sm text-[#1A1A1A]/75 mt-1">{notification.message}</p>
										)}
									</div>

									<div className="flex flex-wrap items-center gap-2 shrink-0">
										{href && (
											<Link href={href} className={`${buttonClass} bg-[#F5F5F5] hover:bg-[#EAEAEA] text-[#1A1A1A]`}>
												View →
											</Link>
										)}
										{!notification.isRead && (
											<button
												type="button"
												onClick={() => void handleMarkRead(notification.id)}
												disabled={busy}
												className={`${buttonClass} bg-[#1A1A1A] text-white hover:bg-black`}
											>
												{busyId === notification.id ? "Saving..." : "Mark read"}
											</button>
										)}
										<button
											type="button"
											onClick={() => void handleDelete(notification.id)}
											disabled={busy}
											className={`${buttonClass} border border-[#E5E5E5] text-[#1A1A1A] hover:bg-red-50 hover:text-red-700`}
										>
											Delete
										</button>
									</div>
								</article>
							);
						})}
					</div>
				)}
			</div>

		</div>
	);
}

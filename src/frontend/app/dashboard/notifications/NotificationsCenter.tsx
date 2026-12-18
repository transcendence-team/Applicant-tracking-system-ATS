"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import Button, { buttonStyles } from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import Pagination from "@/components/ui/Pagination";
import Tag from "@/components/ui/Tag";
import FilterTabs from "@/components/ui/FilterTabs";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type NotificationType } from "@/hooks/useSocket";
import { ApiError, apiFetch, isStaffRole, type UserRole } from "@/utils/api";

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

const emptyTitles = {
	ALL: "No notifications yet",
	UNREAD: "No unread notifications",
};

const PAGE_LIMIT = 20;

function notificationTypeMeta(type: NotificationType): { label: string; badgeClass: string } {
	switch (type) {
		case "APPLICATION_RECEIVED":
			return { label: "Application received", badgeClass: "bg-primary-light text-primary-dark border-primary/20" };
		case "STATUS_CHANGED":
			return { label: "Status updated", badgeClass: "bg-amber-100 text-amber-800 border-amber-200" };
		case "NEW_APPLICANT":
			return { label: "New applicant", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200" };
		case "AI_ANALYSIS_READY":
			return { label: "AI analysis", badgeClass: "bg-purple-100 text-purple-800 border-purple-200" };
		case "JOB_ASSIGNED":
			return { label: "Job assigned", badgeClass: "bg-primary/15 text-primary-dark border-primary/30" };
		case "JOB_CREATED":
			return { label: "Job created", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200" };
		case "JOB_UPDATED":
			return { label: "Job updated", badgeClass: "bg-primary-light text-primary-dark border-primary/20" };
		case "JOB_DELETED":
			return { label: "Job deleted", badgeClass: "bg-red-100 text-red-800 border-red-200" };
		case "RESUME_UPLOADED":
			return { label: "Resume uploaded", badgeClass: "bg-primary-light text-primary-dark border-primary/20" };
		case "RESUME_DELETED":
			return { label: "Resume deleted", badgeClass: "bg-red-100 text-red-800 border-red-200" };
		case "APPLICATION_WITHDRAWN":
			return { label: "Application withdrawn", badgeClass: "bg-orange-100 text-orange-800 border-orange-200" };
	}
}

function notificationHref(notification: NotificationItem, role?: UserRole): string | null {
	if (notification.applicationId !== null) {
		return isStaffRole(role)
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
			if (data.readCount !== undefined) setReadCount(data.readCount);
			else if (filter === "ALL") setReadCount(Math.max(0, data.total - data.unreadCount));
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
	const bulkSize = "min-h-9 @max-xl:px-1.5 @max-xl:py-1 @xl:min-h-10";

	return (
		<div className="@container flex h-full flex-col">
			<PageHeader
				title="Notifications"
				subtitle={
					unreadCount > 0
						? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`
						: "All caught up"
				}
			/>

			<div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-1.5 @xl:mb-5">
				<FilterTabs<FilterMode>
					label="Notification status"
					compact
					options={[
						{ value: "ALL", label: "All" },
						{ value: "UNREAD", label: `Unread (${unreadCount})` },
					]}
					value={filter}
					onChange={(mode) => {
						setFilter(mode);
						setPage(1);
					}}
				/>

				<div
					role="group"
					aria-label="Notification actions"
					className="flex flex-wrap gap-1.5 @xl:grid @xl:w-68 @xl:grid-cols-2 @xl:gap-2"
				>
					<Button
						type="button"
						size="xs"
						onClick={() => void handleMarkAllRead()}
						disabled={busyAction !== null || unreadCount === 0}
						className={bulkSize}
					>
						{busyAction === "read-all" ? "Marking..." : "Mark all as read"}
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => void handleClearRead()}
						disabled={busyAction !== null || readCount === 0}
						className={bulkSize}
					>
						{busyAction === "clear-read" ? "Clearing..." : "Clear read"}
					</Button>
				</div>
			</div>

			<FeedbackMessage className="mb-4 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 font-medium">
				{error}
			</FeedbackMessage>

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{isLoading ? (
					<FeedbackMessage kind="info">Loading notifications...</FeedbackMessage>
				) : items.length === 0 ? (
					<EmptyState
						bordered
						title={emptyTitles[filter]}
						description="Updates about jobs, applications, resumes, and AI evaluations will appear here."
					/>
				) : (
					<div className="space-y-3">
						{items.map((notification) => {
							const meta = notificationTypeMeta(notification.type);
							const href = notificationHref(notification, user?.role);
							const busy = busyId !== null || busyAction !== null;

							return (
								<article
									key={notification.id}
									className={`rounded-[20px] p-5 border transition-colors flex flex-wrap items-start justify-between gap-4 ${
										notification.isRead
											? "bg-white border-primary/15"
											: "bg-primary-light border-primary/25 shadow-sm"
									}`}
								>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											{!notification.isRead && (
												<span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0" aria-label="Unread" />
											)}
											<Tag variant="badge" className={meta.badgeClass}>{meta.label}</Tag>
											<time className="text-xs text-primary-dark/70" dateTime={notification.createdAt}>
												{new Date(notification.createdAt).toLocaleString()}
											</time>
										</div>
										<h2 className="text-sm font-bold text-primary-dark mt-2">{notification.title}</h2>
										{notification.message && (
											<p className="text-sm text-primary-dark/75 mt-1">{notification.message}</p>
										)}
									</div>

									<div className="flex flex-wrap items-center gap-2 shrink-0">
										{href && (
											<Link href={href} className={buttonStyles("secondary", "xs")}>
												View →
											</Link>
										)}
										{!notification.isRead && (
											<Button
												type="button"
												onClick={() => void handleMarkRead(notification.id)}
												disabled={busy}
												size="xs"
											>
												{busyId === notification.id ? "Saving..." : "Mark read"}
											</Button>
										)}
										<Button
											type="button"
											onClick={() => void handleDelete(notification.id)}
											disabled={busy}
											variant="dangerOutline"
											size="xs"
										>
											Delete
										</Button>
									</div>
								</article>
							);
						})}
					</div>
				)}
			</div>

			<Pagination
				compact
				ariaLabel="Notification pages"
				page={page}
				totalPages={totalPages}
				loading={isLoading}
				onPageChange={setPage}
			/>
		</div>
	);
}

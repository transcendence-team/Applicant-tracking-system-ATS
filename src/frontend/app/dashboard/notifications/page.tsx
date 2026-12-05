"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type NotificationType } from "@/hooks/useSocket";
import { ApiError, apiFetch } from "@/utils/api";

type NotificationItem = {
	id: number;
	userId: string;
	applicationId: number | null;
	type: NotificationType;
	title: string;
	message: string | null;
	isRead: boolean;
	readAt?: string | null;
	createdAt: string;
};

type NotificationsResponse = {
	items: NotificationItem[];
	total: number;
	unreadCount: number;
	page: number;
	limit: number;
};

type FilterMode = "ALL" | "UNREAD";

const PAGE_LIMIT = 20;

function notificationTypeMeta(type: NotificationType): {
	label: string;
	badgeClass: string;
} {
	switch (type) {
		case "APPLICATION_RECEIVED":
			return {
				label: "Application Received",
				badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
			};
		case "STATUS_CHANGED":
			return {
				label: "Status Updated",
				badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
			};
		case "NEW_APPLICANT":
			return {
				label: "New Applicant",
				badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
			};
		case "AI_ANALYSIS_READY":
			return {
				label: "AI Analysis Ready",
				badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
			};
		case "JOB_ASSIGNED":
			return {
				label: "Job Assigned",
				badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
			};
	}
}

export default function NotificationsPage() {
	const { user, isStaff } = useAuth();
	const { connected, unreadCount, setUnreadCount, onSocketEvent } = useSocket();
	const [items, setItems] = useState<NotificationItem[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [filter, setFilter] = useState<FilterMode>("ALL");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [markingId, setMarkingId] = useState<number | null>(null);
	const [markingAll, setMarkingAll] = useState(false);

	useEffect(() => {
		if (!user) return;
		let cancelled = false;

		apiFetch<NotificationsResponse>(
			`/api/ats/notifications?page=${page}&limit=${PAGE_LIMIT}`
		)
			.then((data) => {
				if (cancelled) return;
				setItems(data.items);
				setTotal(data.total);
				setUnreadCount(data.unreadCount);
				setError("");
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof ApiError
						? err.message
						: "Could not load notifications."
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [user, page, setUnreadCount]);

	useEffect(() => {
		const offNew = onSocketEvent("notification:new", (payload) => {
			setTotal((prev) => prev + 1);
			if (page === 1) {
				setItems((prev) => {
					if (prev.some((n) => n.id === payload.id)) return prev;
					return [payload, ...prev].slice(0, PAGE_LIMIT);
				});
			}
		});

		const offRead = onSocketEvent("notification:read", (payload) => {
			if (payload.all) {
				setItems((prev) =>
					prev.map((n) => ({
						...n,
						isRead: true,
						readAt: payload.readAt,
					}))
				);
				return;
			}
			if (payload.notificationId !== undefined) {
				setItems((prev) =>
					prev.map((n) =>
						n.id === payload.notificationId
							? { ...n, isRead: true, readAt: payload.readAt }
							: n
					)
				);
			}
		});

		return () => {
			offNew();
			offRead();
		};
	}, [onSocketEvent, page]);

	async function handleMarkRead(id: number) {
		const wasUnread = items.some((n) => n.id === id && !n.isRead);
		setMarkingId(id);
		try {
			const updated = await apiFetch<NotificationItem>(
				`/api/ats/notifications/${id}/read`,
				{ method: "PATCH" }
			);
			setItems((prev) =>
				prev.map((n) => (n.id === id ? { ...n, ...updated, isRead: true } : n))
			);
			if (wasUnread && !connected) {
				setUnreadCount((prev) => Math.max(0, prev - 1));
			}
			setError("");
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: "Could not mark notification as read."
			);
		} finally {
			setMarkingId(null);
		}
	}

	async function handleMarkAllRead() {
		setMarkingAll(true);
		try {
			await apiFetch<{ updatedCount: number; readAt: string | null }>(
				"/api/ats/notifications/read-all",
				{ method: "PATCH" }
			);
			const now = new Date().toISOString();
			setItems((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: now })));
			setUnreadCount(0);
			setError("");
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: "Could not mark all notifications as read."
			);
		} finally {
			setMarkingAll(false);
		}
	}

	const visibleItems =
		filter === "UNREAD" ? items.filter((n) => !n.isRead) : items;
	const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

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
					<button
						type="button"
						onClick={() => void handleMarkAllRead()}
						disabled={markingAll || unreadCount === 0}
						className="px-4 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-xs font-semibold hover:bg-black disabled:opacity-40 cursor-pointer"
					>
						{markingAll ? "Marking..." : "Mark all as read"}
					</button>
				}
			/>

			<div className="flex flex-wrap items-center justify-between gap-3 mb-5">
				<div className="inline-flex rounded-[14px] bg-white p-1 border border-[#E5E5E5]">
					<button
						type="button"
						onClick={() => setFilter("ALL")}
						className={`px-4 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
							filter === "ALL"
								? "bg-[#1A1A1A] text-white"
								: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
						}`}
					>
						All ({total})
					</button>
					<button
						type="button"
						onClick={() => setFilter("UNREAD")}
						className={`px-4 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
							filter === "UNREAD"
								? "bg-[#1A1A1A] text-white"
								: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
						}`}
					>
						Unread ({unreadCount})
					</button>
				</div>

				{totalPages > 1 && (
					<div className="flex items-center gap-2 text-xs">
						<button
							type="button"
							disabled={page <= 1 || loading}
							onClick={() => {
								setLoading(true);
								setPage((p) => Math.max(1, p - 1));
							}}
							className="px-3 py-1.5 rounded-[10px] bg-white border border-[#E5E5E5] font-semibold disabled:opacity-40 cursor-pointer"
						>
							← Prev
						</button>
						<span className="text-[#1A1A1A]/70 font-medium">
							Page {page} of {totalPages}
						</span>
						<button
							type="button"
							disabled={page >= totalPages || loading}
							onClick={() => {
								setLoading(true);
								setPage((p) => Math.min(totalPages, p + 1));
							}}
							className="px-3 py-1.5 rounded-[10px] bg-white border border-[#E5E5E5] font-semibold disabled:opacity-40 cursor-pointer"
						>
							Next →
						</button>
					</div>
				)}
			</div>

			{error && (
				<div className="mb-4 px-4 py-3 rounded-[14px] bg-red-50 text-red-700 border border-red-200 text-sm">
					{error}
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading notifications...</p>
				) : visibleItems.length === 0 ? (
					<div className="bg-white rounded-[24px] p-10 text-center border border-[#EDEDED]">
						<h2 className="text-lg font-semibold text-[#1A1A1A]">
							{filter === "UNREAD"
								? "No unread notifications on this page"
								: "No notifications yet"}
						</h2>
						<p className="text-sm text-[#1A1A1A]/60 mt-1">
							Real-time updates about applications, status changes, and AI evaluations will appear here.
						</p>
					</div>
				) : (
					<div className="space-y-3">
						{visibleItems.map((notification) => {
							const meta = notificationTypeMeta(notification.type);
							const targetHref =
								notification.applicationId !== null
									? isStaff
										? `/dashboard/applications?applicationId=${notification.applicationId}`
										: `/dashboard/myapplications?applicationId=${notification.applicationId}`
									: null;

							return (
								<div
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
												<span
													className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"
													aria-label="Unread"
												/>
											)}
											<span
												className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
											>
												{meta.label}
											</span>
											<span className="text-xs text-[#1A1A1A]/50">
												{new Date(notification.createdAt).toLocaleString()}
											</span>
										</div>

										<h3 className="text-sm font-bold text-[#1A1A1A] mt-2">
											{notification.title}
										</h3>
										{notification.message && (
											<p className="text-sm text-[#1A1A1A]/75 mt-1">
												{notification.message}
											</p>
										)}
									</div>

									<div className="flex items-center gap-2 shrink-0">
										{targetHref && (
											<Link
												href={targetHref}
												className="px-3.5 py-2 rounded-[10px] bg-[#F5F5F5] hover:bg-[#EAEAEA] text-xs font-semibold text-[#1A1A1A]"
											>
												View →
											</Link>
										)}
										{!notification.isRead && (
											<button
												type="button"
												onClick={() => void handleMarkRead(notification.id)}
												disabled={markingId === notification.id}
												className="px-3.5 py-2 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
											>
												{markingId === notification.id
													? "Saving..."
													: "Mark read"}
											</button>
										)}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>
		</div>
	);
}

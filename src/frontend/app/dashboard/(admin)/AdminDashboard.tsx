"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import SectionCard from "@/components/ui/SectionCard";
import Select from "@/components/ui/Select";
import PageHeader from "@/components/dashboard/PageHeader";
import { ApiError, apiFetch, formatRoleLabel, type UserRole } from "@/utils/api";

type Analytics = {
	totalJobs: number;
	totalApplications: number;
	activeApplications: number;
	terminalApplications: number;
	dailyApplications: Array<{ date: string; count: number }>;
};

type Activity = {
	id: number;
	eventType: string;
	entityType: string | null;
	entityId: number | null;
	jobId: number | null;
	createdAt: string;
};

type RoleCount = {
	total: number;
	active: number;
	disabled: number;
};

type UserStatsResponse = {
	total: number;
	active: number;
	disabled: number;
	emailVerified: number;
	emailUnverified: number;
	activeLast7d: number;
	activeLast30d: number;
	neverLoggedIn: number;
	newLast7d: number;
	newLast30d: number;
	byRole: Partial<Record<UserRole, RoleCount>>;
};

type DateRange = "7d" | "30d" | "all";
const PAGE_LIMIT = 20;
const EMPTY_ROLE_COUNT: RoleCount = { total: 0, active: 0, disabled: 0 };

const DATE_RANGE_LABELS: Record<DateRange, string> = {
	"7d": "Last 7 days",
	"30d": "Last 30 days",
	all: "All time",
};

function getRangeDates(range: DateRange): { dateFrom?: string; dateTo?: string } {
	if (range === "all") return {};
	const today = new Date();
	const from = new Date(today);
	from.setUTCDate(from.getUTCDate() - (range === "7d" ? 6 : 29));
	return {
		dateFrom: from.toISOString().slice(0, 10),
		dateTo: today.toISOString().slice(0, 10),
	};
}

function formatEnumLabel(value: string): string {
	return value
		.toLowerCase()
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
	const styles = detail ? "rounded-[14px] p-4" : "rounded-[20px] border border-primary/20 p-5";
	return (
		<div className={`min-w-0 bg-primary-light ${styles}`}>
			<p className={`text-xs text-primary-dark/70 ${detail ? "" : "font-semibold uppercase tracking-wide"}`}>{label}</p>
			<p className={`mt-1 font-bold text-primary-dark ${detail ? "text-2xl" : "text-3xl"}`}>{value}</p>
			{detail && <p className="mt-1 text-[11px] text-primary-dark/70">{detail}</p>}
		</div>
	);
}

export default function AdminDashboard() {
	const [dateRange, setDateRange] = useState<DateRange>("30d");
	const [analytics, setAnalytics] = useState<Analytics | null>(null);
	const [activity, setActivity] = useState<Activity[]>([]);
	const [platform, setPlatform] = useState<UserStatsResponse | null>(null);
	const [analyticsError, setAnalyticsError] = useState("");
	const [loadedActivityRange, setLoadedActivityRange] = useState<DateRange | null>(null);
	const [activityError, setActivityError] = useState("");
	const [platformError, setPlatformError] = useState("");

	useEffect(() => {
		let cancelled = false;

		apiFetch<Analytics>("/api/ats/analytics")
			.then((result) => {
				if (!cancelled) setAnalytics(result);
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setAnalyticsError(err instanceof ApiError ? err.message : "Could not load recruiting analytics.");
				}
			});

		apiFetch<UserStatsResponse>("/api/auth/stats")
			.then((stats) => {
				if (!cancelled) setPlatform(stats);
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setPlatformError(err instanceof ApiError ? err.message : "Could not load platform account summary.");
				}
			});

		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		const params = new URLSearchParams();
		const rangeDates = getRangeDates(dateRange);
		if (rangeDates.dateFrom) params.set("dateFrom", rangeDates.dateFrom);
		if (rangeDates.dateTo) params.set("dateTo", rangeDates.dateTo);
		params.set("page", "1");
		params.set("limit", String(PAGE_LIMIT));

		apiFetch<{ items: Activity[] }>(`/api/ats/recent-activity?${params.toString()}`)
			.then((feed) => {
				if (cancelled) return;
				setActivity(feed.items);
				setActivityError("");
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setActivity([]);
				setActivityError(err instanceof ApiError ? err.message : "Could not load recent recruiting activity.");
			})
			.finally(() => {
				if (!cancelled) setLoadedActivityRange(dateRange);
			});

		return () => {
			cancelled = true;
		};
	}, [dateRange]);

	const analyticsLoading = !analytics && !analyticsError;
	const activityLoading = loadedActivityRange !== dateRange;

	const dailyApplications = useMemo(() => {
		if (!analytics) return [];
		const { dateFrom, dateTo } = getRangeDates(dateRange);
		return analytics.dailyApplications.filter((item) =>
			(!dateFrom || item.date >= dateFrom) && (!dateTo || item.date <= dateTo),
		);
	}, [analytics, dateRange]);
	const maxDaily = Math.max(1, ...dailyApplications.map((item) => item.count));

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Admin Dashboard" />

			<FeedbackMessage className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-3">
				{analyticsError}
			</FeedbackMessage>

			<section aria-label="Recruiting key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{[
					{ label: "Total jobs", value: analytics?.totalJobs },
					{ label: "Total applications", value: analytics?.totalApplications },
					{ label: "Active applications", value: analytics?.activeApplications },
					{ label: "Terminal applications", value: analytics?.terminalApplications },
				].map((metric) => (
					<MetricCard
						key={metric.label}
						label={metric.label}
						value={analyticsLoading ? "…" : analyticsError ? "—" : (metric.value ?? 0).toLocaleString()}
					/>
				))}
			</section>

			<SectionCard
				title="Platform accounts"
				description="Account totals, verification, signups, and recent login activity"
				action={<Link href="/dashboard/users" className="text-sm font-semibold text-primary underline">Manage users →</Link>}
			>
				{platform ? (
					<>
						<div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
							{[
								{ label: "Total accounts", value: platform.total, detail: `${platform.disabled} disabled` },
								{ label: "Active accounts", value: platform.active, detail: `${platform.total ? Math.round((platform.active / platform.total) * 100) : 0}% active` },
								{ label: "Email verified", value: platform.emailVerified, detail: `${platform.emailUnverified} unverified` },
								{ label: "Active (7d)", value: platform.activeLast7d, detail: `${platform.activeLast30d} in 30d` },
								{ label: "New signups (30d)", value: platform.newLast30d, detail: `${platform.newLast7d} in 7d` },
								{ label: "Never logged in", value: platform.neverLoggedIn, detail: "Awaiting first login" },
							].map((item) => (
								<MetricCard key={item.label} label={item.label} value={item.value.toLocaleString()} detail={item.detail} />
							))}
						</div>
						<div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
							{(["ROLE_APPLICANT", "ROLE_HR", "ROLE_ADMIN"] as const).map((role) => {
								const counts = platform.byRole?.[role] ?? EMPTY_ROLE_COUNT;
								return (
									<div key={role} className="rounded-[14px] border border-primary/20 p-4">
										<div className="mb-2 flex items-center justify-between gap-2">
											<p className="text-sm font-semibold text-primary-dark">{formatRoleLabel(role)}</p>
											<span className="text-xs text-primary-dark/70">{counts.total} total</span>
										</div>
										<p className="text-xs text-primary-dark/65">
											{counts.active} active · {counts.disabled} disabled
										</p>
									</div>
								);
							})}
						</div>
					</>
				) : platformError ? (
					<FeedbackMessage>{platformError}</FeedbackMessage>
				) : (
					<FeedbackMessage kind="info">Loading account summary…</FeedbackMessage>
				)}
			</SectionCard>

			<section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
				<SectionCard
					title="Daily applications"
					description="Application submissions over time"
					action={
						<label className="flex flex-wrap items-center gap-2 text-xs font-medium text-primary-dark/70">
							Date range
							<Select
								value={dateRange}
								options={Object.entries(DATE_RANGE_LABELS).map(([value, label]) => ({ value, label }))}
								onChange={(event) => setDateRange(event.target.value as DateRange)}
								className="h-9 rounded-[10px] border border-primary/20 bg-white px-2 text-sm text-primary-dark"
							/>
						</label>
					}
				>
					{dailyApplications.length === 0 ? (
						<p className="py-12 text-center text-sm text-primary-dark/70">
							{analyticsLoading ? "Loading chart…" : "No application activity in this range."}
						</p>
					) : (
						<div className="flex min-h-[160px] items-end gap-2 overflow-x-auto pb-2" role="img" aria-label="Daily application volume chart">
							{dailyApplications.map((item) => (
								<div key={item.date} title={`${item.date}: ${item.count}`} className="flex h-[150px] min-w-8 flex-col items-center gap-1">
									<span className="shrink-0 text-[10px] text-primary-dark/70">{item.count || ""}</span>
									<div className="flex w-full min-w-5 flex-1 items-end">
										<div
											className="w-full rounded-t bg-primary transition-[height]"
											style={{ height: `${Math.max(4, (item.count / maxDaily) * 100)}%` }}
										/>
									</div>
									<span className="shrink-0 text-[9px] text-primary-dark/70">{item.date.slice(5)}</span>
								</div>
							))}
						</div>
					)}
				</SectionCard>

				<SectionCard
					title="Recent recruiting activity"
					action={<span className="text-xs text-primary-dark/70">{DATE_RANGE_LABELS[dateRange]}</span>}
				>
					{activityLoading ? (
						<FeedbackMessage kind="info" className="py-8">Loading activity…</FeedbackMessage>
					) : activityError ? (
						<FeedbackMessage className="rounded-xl border border-red-200 bg-red-50 px-3 py-2">
							{activityError}
						</FeedbackMessage>
					) : activity.length === 0 ? (
						<p className="py-8 text-sm text-primary-dark/70">
							No recruiting activity found.
						</p>
					) : (
						<ol className="max-h-[360px] space-y-3 overflow-y-auto">
							{activity.map((item) => (
								<li key={item.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-primary/15 pb-3 last:border-0">
									<div>
										<p className="text-sm font-medium text-primary-dark">{formatEnumLabel(item.eventType)}</p>
										<p className="text-xs text-primary-dark/70">
											{item.entityType ? `${item.entityType}${item.entityId ? ` #${item.entityId}` : ""}` : "Platform event"}
											{item.jobId ? ` · Job #${item.jobId}` : ""}
										</p>
									</div>
									<time className="shrink-0 text-[11px] text-primary-dark/70" dateTime={item.createdAt}>
										{new Date(item.createdAt).toLocaleString()}
									</time>
								</li>
							))}
						</ol>
					)}
				</SectionCard>
			</section>
		</div>
	);
}

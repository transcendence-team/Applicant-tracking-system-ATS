"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { ApiError, apiFetch, formatRoleLabel, type UserRole } from "@/utils/api";
import { getJobs, type Job } from "@/utils/jobs";

type Analytics = {
	totalJobs: number;
	totalApplications: number;
	activeApplications: number;
	terminalApplications: number;
	pipeline: Array<{ id: number; name: string; isTerminal: boolean; count: number }>;
	dailyApplications: Array<{ date: string; count: number }>;
	recommendations: Array<{ recommendation: string; count: number }>;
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

export default function HrDashboard({ isAdmin = false }: { isAdmin?: boolean }) {
	const [jobs, setJobs] = useState<Job[]>([]);
	const [selectedJobId, setSelectedJobId] = useState("");
	const [dateRange, setDateRange] = useState<DateRange>("30d");
	const [analytics, setAnalytics] = useState<Analytics | null>(null);
	const [activity, setActivity] = useState<Activity[]>([]);
	const [platform, setPlatform] = useState<UserStatsResponse | null>(null);
	const [loadedAnalyticsKey, setLoadedAnalyticsKey] = useState<string | null>(null);
	const [loadedActivityKey, setLoadedActivityKey] = useState<string | null>(null);
	const [jobsError, setJobsError] = useState("");
	const [analyticsErrorState, setAnalyticsErrorState] = useState<{ key: string; message: string } | null>(null);
	const [activityErrorState, setActivityErrorState] = useState<{ key: string; message: string } | null>(null);
	const [platformError, setPlatformError] = useState("");

	useEffect(() => {
		let cancelled = false;
		getJobs({ auth: true })
			.then((items) => {
				if (cancelled) return;
				setJobs(items);
				setJobsError("");
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setJobsError(err instanceof ApiError ? err.message : "Could not load job postings.");
				}
			});

		apiFetch<UserStatsResponse>("/api/auth/stats")
			.then((stats) => {
				if (cancelled) return;
				setPlatform(stats);
				setPlatformError("");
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
		const requestKey = selectedJobId;

		apiFetch<Analytics>(`/api/ats/analytics${selectedJobId ? `?jobId=${selectedJobId}` : ""}`)
			.then((result) => {
				if (cancelled) return;
				setAnalytics(result);
				setAnalyticsErrorState(null);
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setAnalytics(null);
				setAnalyticsErrorState({
					key: requestKey,
					message: err instanceof ApiError ? err.message : "Could not load recruiting analytics.",
				});
			})
			.finally(() => {
				if (!cancelled) setLoadedAnalyticsKey(requestKey);
			});

		return () => {
			cancelled = true;
		};
	}, [selectedJobId]);

	const activityKey = `${selectedJobId}:${dateRange}`;

	useEffect(() => {
		let cancelled = false;
		const params = new URLSearchParams();
		if (selectedJobId) params.set("jobId", selectedJobId);
		const rangeDates = getRangeDates(dateRange);
		if (rangeDates.dateFrom) params.set("dateFrom", rangeDates.dateFrom);
		if (rangeDates.dateTo) params.set("dateTo", rangeDates.dateTo);
		params.set("page", "1");
		params.set("limit", String(PAGE_LIMIT));

		apiFetch<{ items: Activity[] }>(`/api/ats/recent-activity?${params.toString()}`)
			.then((feed) => {
				if (cancelled) return;
				setActivity(feed.items);
				setActivityErrorState(null);
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setActivity([]);
				setActivityErrorState({
					key: activityKey,
					message: err instanceof ApiError ? err.message : "Could not load recent recruiting activity.",
				});
			})
			.finally(() => {
				if (!cancelled) setLoadedActivityKey(activityKey);
			});

		return () => {
			cancelled = true;
		};
	}, [activityKey, dateRange, selectedJobId]);

	const analyticsLoading = loadedAnalyticsKey !== selectedJobId;
	const activityLoading = loadedActivityKey !== activityKey;
	const analyticsError = analyticsErrorState?.key === selectedJobId ? analyticsErrorState.message : "";
	const activityError = activityErrorState?.key === activityKey ? activityErrorState.message : "";

	const dailyApplications = useMemo(() => {
		if (!analytics) return [];
		const { dateFrom, dateTo } = getRangeDates(dateRange);
		return analytics.dailyApplications.filter((item) =>
			(!dateFrom || item.date >= dateFrom) && (!dateTo || item.date <= dateTo),
		);
	}, [analytics, dateRange]);
	const maxDaily = Math.max(1, ...dailyApplications.map((item) => item.count));
	const maxPipeline = Math.max(1, ...(analytics?.pipeline.map((stage) => stage.count) ?? []));
	const maxRecommendation = Math.max(1, ...(analytics?.recommendations.map((item) => item.count) ?? []));

	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title={isAdmin ? "Admin Dashboard" : "HR Dashboard"}
				subtitle={
					isAdmin
						? "Recruiting activity, pipeline health, and platform insights"
						: "Recruiting activity, pipeline health, and job insights"
				}
				action={
					<>
						<select
							aria-label="Filter analytics by job posting"
							value={selectedJobId}
							onChange={(event) => setSelectedJobId(event.target.value)}
							className="h-10 max-w-xs rounded-[12px] border border-primary/20 bg-white px-3 text-sm"
						>
							<option value="">All job postings</option>
							{jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
						</select>
						{jobsError && <span role="alert" className="text-sm text-red-600">{jobsError}</span>}
						<Link href="/dashboard/jobs" className="inline-flex h-10 items-center rounded-[12px] primary-action px-4 text-sm font-semibold">
							Manage jobs
						</Link>
						<Link href="/dashboard/applications" className="inline-flex h-10 items-center rounded-[12px] secondary-action px-4 text-sm font-semibold">
							Open pipeline
						</Link>
					</>
				}
			/>

			{analyticsError && (
				<p role="alert" className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
					{analyticsError}
				</p>
			)}

			<section aria-label="Recruiting key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{[
					{ label: "Total jobs", value: analytics?.totalJobs },
					{ label: "Total applications", value: analytics?.totalApplications },
					{ label: "Active applications", value: analytics?.activeApplications },
					{ label: "Terminal applications", value: analytics?.terminalApplications },
				].map((metric) => (
					<div key={metric.label} className="flex flex-col gap-1 rounded-[20px] border border-primary/20 bg-primary-light p-5">
						<span className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">{metric.label}</span>
						<span className="text-3xl font-bold text-primary-dark">
							{analyticsLoading ? "…" : analyticsError ? "—" : (metric.value ?? 0).toLocaleString()}
						</span>
					</div>
				))}
			</section>

			<section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
				<div className="flex min-h-[260px] flex-col gap-4 rounded-[20px] border border-primary/20 bg-white p-6 xl:col-span-2">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<h2 className="text-base font-bold text-primary-dark">Daily applications</h2>
							<p className="text-xs text-primary-dark/70">Application submissions over time</p>
						</div>
						<label className="flex items-center gap-2 text-xs font-medium text-primary-dark/70">
							Date range
							<select
								value={dateRange}
								onChange={(event) => setDateRange(event.target.value as DateRange)}
								className="h-9 rounded-[10px] border border-primary/20 bg-white px-2 text-sm text-primary-dark"
							>
								<option value="7d">{DATE_RANGE_LABELS["7d"]}</option>
								<option value="30d">{DATE_RANGE_LABELS["30d"]}</option>
								<option value="all">{DATE_RANGE_LABELS.all}</option>
							</select>
						</label>
					</div>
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
				</div>

				<div className="rounded-[20px] border border-primary/20 bg-white p-6">
					<h2 className="mb-4 text-base font-bold text-primary-dark">AI recommendations</h2>
					{!analytics?.recommendations.length ? (
						<p className="py-8 text-sm text-primary-dark/70">
							{analyticsLoading ? "Loading recommendations…" : "No AI recommendations yet."}
						</p>
					) : (
						<div className="space-y-4">
							{analytics.recommendations.map((item) => (
								<div key={item.recommendation}>
									<div className="mb-1 flex justify-between gap-2 text-xs">
										<span className="font-medium text-primary-dark">{formatEnumLabel(item.recommendation)}</span>
										<span className="text-primary-dark/70">{item.count}</span>
									</div>
									<div className="h-2 overflow-hidden rounded-full bg-primary-light">
										<div className="h-full rounded-full bg-primary" style={{ width: `${(item.count / maxRecommendation) * 100}%` }} />
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</section>

			<section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
				<div className="rounded-[20px] border border-primary/20 bg-white p-6">
					<h2 className="mb-4 text-base font-bold text-primary-dark">Application pipeline</h2>
					{!analytics?.pipeline.length ? (
						<p className="py-8 text-sm text-primary-dark/70">
							{analyticsLoading ? "Loading pipeline…" : "No pipeline stages found."}
						</p>
					) : (
						<div className="space-y-4">
							{analytics.pipeline.map((stage) => (
								<div key={stage.id}>
									<div className="mb-1 flex justify-between gap-3 text-xs">
										<span className="font-medium text-primary-dark">{stage.name}{stage.isTerminal ? " · terminal" : ""}</span>
										<span className="text-primary-dark/70">{stage.count}</span>
									</div>
									<div className="h-2.5 overflow-hidden rounded-full bg-primary-light">
										<div className="h-full rounded-full bg-primary" style={{ width: `${(stage.count / maxPipeline) * 100}%` }} />
									</div>
								</div>
							))}
						</div>
					)}
				</div>

				<div className="rounded-[20px] border border-primary/20 bg-white p-6">
					<div className="mb-4 flex items-baseline justify-between gap-3">
						<h2 className="text-base font-bold text-primary-dark">Recent recruiting activity</h2>
						<span className="text-xs text-primary-dark/70">{DATE_RANGE_LABELS[dateRange]}</span>
					</div>
					{activityError ? (
						<p role="alert" className="rounded-[12px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
							{activityError}
						</p>
					) : activity.length === 0 ? (
						<p className="py-8 text-sm text-primary-dark/70">
							{activityLoading ? "Loading activity…" : "No recruiting activity found."}
						</p>
					) : (
						<ol className="max-h-[360px] space-y-3 overflow-y-auto">
							{activity.map((item) => (
								<li key={item.id} className="flex items-start justify-between gap-4 border-b border-primary/15 pb-3 last:border-0">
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
				</div>
			</section>

			<section aria-label="Platform account summary" className="rounded-[20px] border border-primary/20 bg-white p-6">
				<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 className="text-base font-bold text-primary-dark">Platform accounts</h2>
						<p className="text-xs text-primary-dark/70">Account totals, verification, signups, and recent login activity</p>
					</div>
					{isAdmin && <Link href="/dashboard/users" className="text-sm font-semibold text-primary underline">Manage users →</Link>}
				</div>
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
								<div key={item.label} className="rounded-[14px] bg-primary-light p-4">
									<p className="text-xs text-primary-dark/70">{item.label}</p>
									<p className="mt-1 text-2xl font-bold text-primary-dark">{item.value.toLocaleString()}</p>
									<p className="mt-1 text-[11px] text-primary-dark/70">{item.detail}</p>
								</div>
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
					<p role="alert" className="text-sm text-red-600">{platformError}</p>
				) : (
					<p className="text-sm text-primary-dark/70">Loading account summary…</p>
				)}
				{isAdmin && (
					<div className="mt-4">
						<Link href="/dashboard/audit" className="text-sm font-semibold text-primary underline">Review audit logs →</Link>
					</div>
				)}
			</section>
		</div>
	);
}

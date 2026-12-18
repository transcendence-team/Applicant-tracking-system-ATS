"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import Avatar from "@/components/ui/Avatar";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import FilterBar, { FilterField, filterControl } from "@/components/ui/FilterBar";
import Select from "@/components/ui/Select";
import Pagination from "@/components/ui/Pagination";
import { ApiError, apiFetch } from "@/utils/api";

type AuditLog = {
	id: number;
	userId: string | null;
	action: string;
	entityType: string | null;
	entityId: number | null;
	oldValues: unknown;
	newValues: unknown;
	ipAddress: string | null;
	userAgent: string | null;
	createdAt: string;
};

type AuditPage = {
	items: AuditLog[];
	total: number;
	page: number;
	limit: number;
	totalPages: number;
};

const PAGE_LIMIT = 25;
const FILTER_DEBOUNCE_MS = 350;
const FILTER_KEYS = ["entityType", "action", "userId", "dateFrom", "dateTo"] as const;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE_OPTIONS = [
	{ value: "", label: "All entities" },
	{ value: "job", label: "Job" },
	{ value: "application", label: "Application" },
	{ value: "resume", label: "Resume" },
	{ value: "skill", label: "Skill" },
] as const;

function parsePage(raw: string | null): number {
	if (!raw || !/^\d+$/.test(raw)) return 1;
	return Math.max(1, Number.parseInt(raw, 10));
}

const ACRONYMS = new Set(["id", "gdpr", "ai", "url", "pdf"]);
const ISO_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatFieldLabel(key: string): string {
	const words = key
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.trim()
		.split(/\s+/);
	return words
		.map((word, index) => {
			const lower = word.toLowerCase();
			if (ACRONYMS.has(lower)) return lower.toUpperCase();
			return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
		})
		.join(" ");
}

function formatFieldValue(value: unknown): string {
	if (value === null || value === undefined || value === "") return "—";
	if (typeof value === "boolean") return value ? "Yes" : "No";
	if (typeof value === "number") return value.toLocaleString();
	if (typeof value === "string") {
		if (ISO_TIMESTAMP_REGEX.test(value)) {
			const parsed = new Date(value);
			if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleString();
		}
		return value;
	}
	if (Array.isArray(value)) {
		return value.length === 0 ? "—" : value.map(formatFieldValue).join(", ");
	}
	if (isRecord(value)) {
		const entries = Object.entries(value);
		if (entries.length === 0) return "—";
		return entries
			.map(([k, v]) => `${formatFieldLabel(k)}: ${formatFieldValue(v)}`)
			.join(" · ");
	}
	return String(value);
}

function AuditChanges({ oldValues, newValues }: { oldValues: unknown; newValues: unknown }) {
	const hasOld = oldValues !== null && oldValues !== undefined;
	const hasNew = newValues !== null && newValues !== undefined;

	if (!hasOld && !hasNew) {
		return <span className="text-xs text-primary-dark/50">—</span>;
	}

	return (
		<details>
			<summary className="cursor-pointer text-xs font-semibold text-primary">View changes</summary>
			<div className="mt-2 max-h-56 overflow-auto rounded-xl border border-primary/15 bg-white p-2.5 text-xs">
				{isRecord(oldValues) && isRecord(newValues) ? (
					<dl className="space-y-1.5">
						{[...new Set([...Object.keys(oldValues), ...Object.keys(newValues)])].map((key) => {
							const before = formatFieldValue(oldValues[key]);
							const after = formatFieldValue(newValues[key]);
							const changed = before !== after;
							return (
								<div key={key} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
									<dt className="font-semibold text-primary-dark/70">{formatFieldLabel(key)}:</dt>
									<dd className="min-w-0 wrap-anywhere">
										{changed ? (
											<>
												<span className="text-red-600/80 line-through">{before}</span>
												<span className="mx-1 text-primary-dark/50">→</span>
												<span className="font-medium text-emerald-700">{after}</span>
											</>
										) : (
											<span className="text-primary-dark">{after}</span>
										)}
									</dd>
								</div>
							);
						})}
					</dl>
				) : hasOld && hasNew ? (
					<p className="wrap-anywhere">
						<span className="text-red-600/80 line-through">{formatFieldValue(oldValues)}</span>
						<span className="mx-1 text-primary-dark/50">→</span>
						<span className="font-medium text-emerald-700">{formatFieldValue(newValues)}</span>
					</p>
				) : (
					<div className="space-y-1.5">
						<p className="text-[11px] font-semibold uppercase tracking-wide text-primary-dark/60">
							{hasNew ? "Created" : "Removed"}
						</p>
						{(() => {
							const snapshot = hasNew ? newValues : oldValues;
							const entries = isRecord(snapshot) ? Object.entries(snapshot) : null;
							return entries && entries.length > 0 ? (
								<dl className="space-y-1">
									{entries.map(([key, value]) => (
										<div key={key} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
											<dt className="font-semibold text-primary-dark/70">{formatFieldLabel(key)}:</dt>
											<dd className="min-w-0 wrap-anywhere text-primary-dark">{formatFieldValue(value)}</dd>
										</div>
									))}
								</dl>
							) : (
								<p className="wrap-anywhere text-primary-dark">{formatFieldValue(snapshot)}</p>
							);
						})()}
					</div>
				)}
			</div>
		</details>
	);
}

export default function AuditLogsView() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryString = searchParams.toString();
	const page = parsePage(searchParams.get("page"));

	const urlEntityType = searchParams.get("entityType") ?? "";
	const urlAction = searchParams.get("action") ?? "";
	const urlUserId = searchParams.get("userId") ?? "";
	const urlDateFrom = searchParams.get("dateFrom") ?? "";
	const urlDateTo = searchParams.get("dateTo") ?? "";

	const [actionDraft, setActionDraft] = useState(urlAction);
	const [prevUrlAction, setPrevUrlAction] = useState(urlAction);
	if (prevUrlAction !== urlAction) {
		setPrevUrlAction(urlAction);
		setActionDraft(urlAction);
	}

	const [userIdDraft, setUserIdDraft] = useState(urlUserId);
	const [prevUrlUserId, setPrevUrlUserId] = useState(urlUserId);
	if (prevUrlUserId !== urlUserId) {
		setPrevUrlUserId(urlUserId);
		setUserIdDraft(urlUserId);
	}

	const [result, setResult] = useState<AuditPage | null>(null);
	const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
	const [fetchError, setFetchError] = useState<{ query: string; message: string } | null>(null);

	const trimmedUserIdDraft = userIdDraft.trim();
	const userIdDraftInvalid = trimmedUserIdDraft.length > 0 && !UUID_REGEX.test(trimmedUserIdDraft);

	let validationError = "";
	if (urlUserId && !UUID_REGEX.test(urlUserId.trim())) {
		validationError = "User ID must be a valid UUID.";
	} else if (urlDateFrom && urlDateTo && urlDateFrom > urlDateTo) {
		validationError = "Start date must not be after end date.";
	}

	const updateFilters = useCallback(
		(updates: Partial<Record<(typeof FILTER_KEYS)[number], string>>) => {
			const params = new URLSearchParams(queryString);
			for (const [key, rawValue] of Object.entries(updates)) {
				const clean = (rawValue ?? "").trim();
				if (clean) params.set(key, clean);
				else params.delete(key);
			}
			params.delete("page");
			router.replace(params.size ? `${pathname}?${params.toString()}` : pathname);
		},
		[pathname, queryString, router],
	);

	useEffect(() => {
		const nextAction = actionDraft.trim();
		const nextUserId = userIdDraft.trim();
		const actionChanged = nextAction !== urlAction;
		const userIdChanged =
			nextUserId !== urlUserId && (nextUserId === "" || UUID_REGEX.test(nextUserId));

		if (!actionChanged && !userIdChanged) return;

		const timer = setTimeout(() => {
			const updates: Partial<Record<(typeof FILTER_KEYS)[number], string>> = {};
			if (actionChanged) updates.action = nextAction;
			if (userIdChanged) updates.userId = nextUserId;
			updateFilters(updates);
		}, FILTER_DEBOUNCE_MS);

		return () => clearTimeout(timer);
	}, [actionDraft, updateFilters, urlAction, urlUserId, userIdDraft]);

	useEffect(() => {
		if (validationError) return;

		let cancelled = false;
		const source = new URLSearchParams(queryString);
		const params = new URLSearchParams();
		for (const key of FILTER_KEYS) {
			const value = source.get(key)?.trim();
			if (value) params.set(key, value);
		}
		params.set("page", String(page));
		params.set("limit", String(PAGE_LIMIT));

		apiFetch<AuditPage>(`/api/ats/audit-logs?${params.toString()}`)
			.then((data) => {
				if (cancelled) return;
				setResult(data);
				setFetchError(null);
				const lastPage = Math.max(1, data.totalPages);
				if (page > lastPage) {
					const corrected = new URLSearchParams(queryString);
					if (lastPage <= 1) corrected.delete("page");
					else corrected.set("page", String(lastPage));
					router.replace(corrected.size ? `${pathname}?${corrected.toString()}` : pathname);
				}
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setResult(null);
				setFetchError({
					query: queryString,
					message: err instanceof ApiError ? err.message : "Could not load audit logs.",
				});
			})
			.finally(() => {
				if (!cancelled) setLoadedQuery(queryString);
			});

		return () => {
			cancelled = true;
		};
	}, [page, pathname, queryString, router, validationError]);

	function setPage(nextPage: number) {
		const params = new URLSearchParams(queryString);
		if (nextPage <= 1) params.delete("page");
		else params.set("page", String(nextPage));
		router.replace(params.size ? `${pathname}?${params.toString()}` : pathname);
	}

	function handleDraftKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter") return;
		event.preventDefault();
		const updates: Partial<Record<(typeof FILTER_KEYS)[number], string>> = {
			action: actionDraft.trim(),
		};
		if (!userIdDraftInvalid) {
			updates.userId = trimmedUserIdDraft;
		}
		updateFilters(updates);
	}

	function clearFilters() {
		setActionDraft("");
		setUserIdDraft("");
		router.replace(pathname);
	}

	const loading = !validationError && loadedQuery !== queryString;
	const currentFetchError = fetchError?.query === queryString ? fetchError.message : "";
	const activeError = validationError || currentFetchError;
	const visibleResult = activeError ? null : result;
	const activeCount = [urlEntityType, trimmedUserIdDraft, urlDateFrom, urlDateTo].filter(Boolean).length;
	const entityOptions = urlEntityType && !ENTITY_TYPE_OPTIONS.some((option) => option.value === urlEntityType)
		? [...ENTITY_TYPE_OPTIONS, { value: urlEntityType, label: urlEntityType }]
		: ENTITY_TYPE_OPTIONS;

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader title="Audit logs"/>
			<FilterBar
				label="Audit log filters"
				searchLabel="Filter by action"
				placeholder="Action, e.g. APPLICATION_CREATED"
				search={actionDraft}
				searchMaxLength={100}
				onSearch={setActionDraft}
				onSearchKeyDown={handleDraftKeyDown}
				onReset={clearFilters}
				activeCount={activeCount}
			>
				<FilterField label="Entity type">
					<Select
						options={entityOptions}
						value={urlEntityType}
						onChange={(event) => updateFilters({ entityType: event.target.value })}
						className={filterControl}
					/>
				</FilterField>
				<FilterField label="User ID">
					<input
						maxLength={36}
						value={userIdDraft}
						onChange={(event) => setUserIdDraft(event.target.value)}
						onKeyDown={handleDraftKeyDown}
						aria-invalid={userIdDraftInvalid || undefined}
						placeholder="UUID"
						className={filterControl}
					/>
					{userIdDraftInvalid && (
						<span role="alert" className="text-xs font-normal text-amber-700">
							Enter a valid UUID to filter by user.
						</span>
					)}
				</FilterField>
				<FilterField label="From">
					<input
						type="date"
						value={urlDateFrom}
						max={urlDateTo || undefined}
						onChange={(event) => updateFilters({ dateFrom: event.target.value })}
						className={filterControl}
					/>
				</FilterField>
				<FilterField label="To">
					<input
						type="date"
						value={urlDateTo}
						min={urlDateFrom || undefined}
						onChange={(event) => updateFilters({ dateTo: event.target.value })}
						className={filterControl}
					/>
				</FilterField>
			</FilterBar>

			<FeedbackMessage className="mb-4 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3">
				{activeError}
			</FeedbackMessage>

			<div className="@container min-h-0 flex-1 overflow-auto rounded-[20px] border border-primary/20 bg-white">
				{loading && !visibleResult ? (
					<FeedbackMessage kind="info" className="py-12 text-center">Loading audit logs…</FeedbackMessage>
				) : !visibleResult?.items.length ? (
					<div className="py-12 text-center">
						<EmptyState title={activeError ? "Audit logs could not be loaded." : "No audit records match these filters."} />
					</div>
				) : (
					<table className="w-full table-fixed text-left text-sm @max-4xl:block">
						<thead className="sticky top-0 bg-primary-light text-xs uppercase tracking-wide text-primary-dark/70 @max-4xl:sr-only">
							<tr>
								{["Timestamp", "Action", "Entity", "User ID", "Details"].map((column) => (
									<th key={column} scope="col" className="px-4 py-3 font-semibold">{column}</th>
								))}
							</tr>
						</thead>
						<tbody className="divide-y divide-primary/15 @max-4xl:block">
							{visibleResult.items.map((log) => (
								<tr
									key={log.id}
									className="align-top wrap-anywhere hover:bg-primary-light @max-4xl:grid @max-4xl:gap-2 @max-4xl:p-4 @4xl:[&>td]:p-4"
								>
									<td className="text-xs text-primary-dark/70">
										<time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
									</td>
									<td className="font-semibold">{log.action}</td>
									<td className="text-primary-dark/75">
										<span className="@4xl:hidden">Entity: </span>
										{log.entityType ?? "—"}{log.entityId !== null ? ` #${log.entityId}` : ""}
									</td>
									<td className="font-mono text-xs text-primary-dark/65">
										<span className="font-sans @4xl:hidden">User ID: </span>
										{log.userId ? (
											<div className="inline-flex items-center gap-2 align-middle">
												<Avatar
													userId={log.userId}
													initials={log.userId.slice(0, 2).toUpperCase()}
													alt="Actor avatar"
													size="xs"
												/>
												<span className="break-all">{log.userId}</span>
											</div>
										) : "System"}
									</td>
									<td>
										<AuditChanges oldValues={log.oldValues} newValues={log.newValues} />
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>

			{visibleResult && (
				<div className="pt-4">
					<Pagination
						page={page}
						totalPages={visibleResult.totalPages}
						total={visibleResult.total}
						loading={loading}
						ariaLabel="Audit log pages"
						onPageChange={setPage}
					/>
				</div>
			)}
		</div>
	);
}

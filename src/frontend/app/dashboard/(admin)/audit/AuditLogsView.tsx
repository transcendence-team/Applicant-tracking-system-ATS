"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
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

function serializedValues(value: unknown): string {
	if (value === null || value === undefined) return "—";
	return JSON.stringify(value, null, 2);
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
	const hasFilters = Boolean(
		urlEntityType ||
			urlAction ||
			urlUserId ||
			urlDateFrom ||
			urlDateTo ||
			actionDraft.trim() ||
			trimmedUserIdDraft,
	);
	const hasCustomEntityType =
		Boolean(urlEntityType) && !ENTITY_TYPE_OPTIONS.some((option) => option.value === urlEntityType);

	const subtitle = validationError
		? "Invalid filter values"
		: loading
			? "Loading audit records..."
			: currentFetchError
				? "Could not load audit records"
				: `${(visibleResult?.total ?? 0).toLocaleString()} matching records`;

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader
				title="Audit logs"
				subtitle={subtitle}
				action={
					hasFilters ? (
						<button
							type="button"
							onClick={clearFilters}
							className="h-10 cursor-pointer rounded-[12px] secondary-action px-4 text-sm font-semibold"
						>
							Clear filters
						</button>
					) : undefined
				}
			/>

			<section aria-label="Audit log filters" className="mb-5 grid grid-cols-1 gap-3 rounded-[20px] bg-primary-light p-4 sm:grid-cols-2 xl:grid-cols-5">
				<label className="flex flex-col gap-1 text-xs font-semibold text-primary-dark/70">
					Entity type
					<select
						value={urlEntityType}
						onChange={(event) => updateFilters({ entityType: event.target.value })}
						className="h-10 rounded-[10px] border border-primary/20 bg-white px-3 text-sm font-normal text-primary-dark"
					>
						{ENTITY_TYPE_OPTIONS.map((option) => (
							<option key={option.value || "all"} value={option.value}>
								{option.label}
							</option>
						))}
						{hasCustomEntityType && <option value={urlEntityType}>{urlEntityType}</option>}
					</select>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-primary-dark/70">
					Action
					<input
						maxLength={100}
						value={actionDraft}
						onChange={(event) => setActionDraft(event.target.value)}
						onKeyDown={handleDraftKeyDown}
						placeholder="e.g. APPLICATION_CREATED"
						className="h-10 rounded-[10px] border border-primary/20 bg-white px-3 text-sm font-normal text-primary-dark"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-primary-dark/70">
					User ID
					<input
						maxLength={36}
						value={userIdDraft}
						onChange={(event) => setUserIdDraft(event.target.value)}
						onKeyDown={handleDraftKeyDown}
						aria-invalid={userIdDraftInvalid || undefined}
						placeholder="UUID"
						className="h-10 rounded-[10px] border border-primary/20 bg-white px-3 text-sm font-normal text-primary-dark"
					/>
					{userIdDraftInvalid && (
						<span className="text-[11px] font-normal text-amber-700">
							Enter a valid UUID to filter by user.
						</span>
					)}
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-primary-dark/70">
					From
					<input
						type="date"
						value={urlDateFrom}
						max={urlDateTo || undefined}
						onChange={(event) => updateFilters({ dateFrom: event.target.value })}
						className="h-10 rounded-[10px] border border-primary/20 bg-white px-3 text-sm font-normal text-primary-dark"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-primary-dark/70">
					To
					<input
						type="date"
						value={urlDateTo}
						min={urlDateFrom || undefined}
						onChange={(event) => updateFilters({ dateTo: event.target.value })}
						className="h-10 rounded-[10px] border border-primary/20 bg-white px-3 text-sm font-normal text-primary-dark"
					/>
				</label>
			</section>

			{activeError && (
				<p role="alert" className="mb-4 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
					{activeError}
				</p>
			)}

			<div className="min-h-0 flex-1 overflow-auto rounded-[20px] border border-primary/20 bg-white">
				<table className="w-full min-w-[850px] border-collapse text-left text-sm">
					<thead className="sticky top-0 bg-primary-light text-xs uppercase tracking-wide text-primary-dark/70">
						<tr>
							<th className="px-4 py-3 font-semibold">Timestamp</th>
							<th className="px-4 py-3 font-semibold">Action</th>
							<th className="px-4 py-3 font-semibold">Entity</th>
							<th className="px-4 py-3 font-semibold">User ID</th>
							<th className="px-4 py-3 font-semibold">Details</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-primary/15">
						{loading && !visibleResult ? (
							<tr><td colSpan={5} className="px-4 py-12 text-center text-primary-dark/70">Loading audit logs…</td></tr>
						) : visibleResult?.items.length ? visibleResult.items.map((log) => (
							<tr key={log.id} className="align-top hover:bg-primary-light">
								<td className="whitespace-nowrap px-4 py-4 text-xs text-primary-dark/70">
									<time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
								</td>
								<td className="px-4 py-4 font-semibold text-primary-dark">{log.action}</td>
								<td className="px-4 py-4 text-primary-dark/75">
									{log.entityType ?? "—"}{log.entityId !== null ? ` #${log.entityId}` : ""}
								</td>
								<td className="max-w-48 break-all px-4 py-4 font-mono text-xs text-primary-dark/65">{log.userId ?? "System"}</td>
								<td className="px-4 py-4">
									<details>
										<summary className="cursor-pointer text-xs font-semibold text-primary">View changes</summary>
										<div className="mt-2 grid max-w-xl gap-2 text-xs md:grid-cols-2">
											<div>
												<p className="mb-1 font-semibold">Before</p>
												<pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-primary-light p-2">{serializedValues(log.oldValues)}</pre>
											</div>
											<div>
												<p className="mb-1 font-semibold">After</p>
												<pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-primary-light p-2">{serializedValues(log.newValues)}</pre>
											</div>
										</div>
									</details>
								</td>
							</tr>
						)) : (
							<tr>
								<td colSpan={5} className="px-4 py-12 text-center text-primary-dark/70">
									{activeError ? "Audit logs could not be loaded." : "No audit records match these filters."}
								</td>
							</tr>
						)}
					</tbody>
				</table>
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

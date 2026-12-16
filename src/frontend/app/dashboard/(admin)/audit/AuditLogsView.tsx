"use client";

import { useEffect, useState } from "react";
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
const FILTER_KEYS = ["entityType", "action", "userId", "dateFrom", "dateTo"] as const;

function serializedValues(value: unknown): string {
	if (value === null || value === undefined) return "—";
	return JSON.stringify(value, null, 2);
}

export default function AuditLogsView() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryString = searchParams.toString();
	const page = Math.max(1, Number(searchParams.get("page")) || 1);
	const [result, setResult] = useState<AuditPage | null>(null);
	const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
	const [error, setError] = useState("");
	const loading = loadedQuery !== queryString;

	useEffect(() => {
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
				setError("");
				const lastPage = Math.max(1, data.totalPages);
				if (page > lastPage) {
					const corrected = new URLSearchParams(queryString);
					corrected.set("page", String(lastPage));
					router.replace(`${pathname}?${corrected.toString()}`);
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setError(err instanceof ApiError ? err.message : "Could not load audit logs.");
				}
			})
			.finally(() => {
				if (!cancelled) setLoadedQuery(queryString);
			});
		return () => {
			cancelled = true;
		};
	}, [page, pathname, queryString, router]);

	function setFilter(key: string, value: string) {
		const params = new URLSearchParams(queryString);
		const clean = value.trim();
		if (clean) params.set(key, clean);
		else params.delete(key);
		params.delete("page");
		router.replace(params.size ? `${pathname}?${params.toString()}` : pathname);
	}

	function setPage(nextPage: number) {
		const params = new URLSearchParams(queryString);
		if (nextPage <= 1) params.delete("page");
		else params.set("page", String(nextPage));
		router.replace(params.size ? `${pathname}?${params.toString()}` : pathname);
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader
				title="Audit logs"
				subtitle={loading ? "Loading audit records..." : `${(result?.total ?? 0).toLocaleString()} matching records`}
			/>

			<section aria-label="Audit log filters" className="mb-5 grid grid-cols-1 gap-3 rounded-[20px] bg-[#EDEDED] p-4 sm:grid-cols-2 xl:grid-cols-5">
				<label className="flex flex-col gap-1 text-xs font-semibold text-[#1A1A1A]/70">
					Entity type
					<input
						maxLength={100}
						value={searchParams.get("entityType") ?? ""}
						onChange={(event) => setFilter("entityType", event.target.value)}
						placeholder="e.g. application"
						className="h-10 rounded-[10px] border border-[#E5E5E5] bg-white px-3 text-sm font-normal text-[#1A1A1A]"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-[#1A1A1A]/70">
					Action
					<input
						maxLength={100}
						value={searchParams.get("action") ?? ""}
						onChange={(event) => setFilter("action", event.target.value)}
						placeholder="e.g. APPLICATION_CREATED"
						className="h-10 rounded-[10px] border border-[#E5E5E5] bg-white px-3 text-sm font-normal text-[#1A1A1A]"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-[#1A1A1A]/70">
					User ID
					<input
						maxLength={36}
						value={searchParams.get("userId") ?? ""}
						onChange={(event) => setFilter("userId", event.target.value)}
						placeholder="UUID"
						className="h-10 rounded-[10px] border border-[#E5E5E5] bg-white px-3 text-sm font-normal text-[#1A1A1A]"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-[#1A1A1A]/70">
					From
					<input
						type="date"
						value={searchParams.get("dateFrom") ?? ""}
						onChange={(event) => setFilter("dateFrom", event.target.value)}
						className="h-10 rounded-[10px] border border-[#E5E5E5] bg-white px-3 text-sm font-normal text-[#1A1A1A]"
					/>
				</label>
				<label className="flex flex-col gap-1 text-xs font-semibold text-[#1A1A1A]/70">
					To
					<input
						type="date"
						value={searchParams.get("dateTo") ?? ""}
						onChange={(event) => setFilter("dateTo", event.target.value)}
						className="h-10 rounded-[10px] border border-[#E5E5E5] bg-white px-3 text-sm font-normal text-[#1A1A1A]"
					/>
				</label>
			</section>

			{error && <p role="alert" className="mb-4 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

			<div className="min-h-0 flex-1 overflow-auto rounded-[20px] border border-[#E5E5E5] bg-white">
				<table className="w-full min-w-[850px] border-collapse text-left text-sm">
					<thead className="sticky top-0 bg-[#F7F7F7] text-xs uppercase tracking-wide text-[#1A1A1A]/60">
						<tr>
							<th className="px-4 py-3 font-semibold">Timestamp</th>
							<th className="px-4 py-3 font-semibold">Action</th>
							<th className="px-4 py-3 font-semibold">Entity</th>
							<th className="px-4 py-3 font-semibold">User ID</th>
							<th className="px-4 py-3 font-semibold">Details</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-[#F0F0F0]">
						{loading && !result ? (
							<tr><td colSpan={5} className="px-4 py-12 text-center text-[#1A1A1A]/55">Loading audit logs…</td></tr>
						) : result?.items.length ? result.items.map((log) => (
							<tr key={log.id} className="align-top hover:bg-[#FAFAFA]">
								<td className="whitespace-nowrap px-4 py-4 text-xs text-[#1A1A1A]/70">
									<time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
								</td>
								<td className="px-4 py-4 font-semibold text-[#1A1A1A]">{log.action}</td>
								<td className="px-4 py-4 text-[#1A1A1A]/75">
									{log.entityType ?? "—"}{log.entityId !== null ? ` #${log.entityId}` : ""}
								</td>
								<td className="max-w-48 break-all px-4 py-4 font-mono text-xs text-[#1A1A1A]/65">{log.userId ?? "System"}</td>
								<td className="px-4 py-4">
									<details>
										<summary className="cursor-pointer text-xs font-semibold text-[#1A1A1A]/70">View changes</summary>
										<div className="mt-2 grid max-w-xl gap-2 text-xs md:grid-cols-2">
											<div>
												<p className="mb-1 font-semibold">Before</p>
												<pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#F7F7F7] p-2">{serializedValues(log.oldValues)}</pre>
											</div>
											<div>
												<p className="mb-1 font-semibold">After</p>
												<pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#F7F7F7] p-2">{serializedValues(log.newValues)}</pre>
											</div>
										</div>
									</details>
								</td>
							</tr>
						)) : (
							<tr><td colSpan={5} className="px-4 py-12 text-center text-[#1A1A1A]/55">{error ? "Audit logs could not be loaded." : "No audit records match these filters."}</td></tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="pt-4">
				<Pagination
					page={page}
					totalPages={result?.totalPages ?? 1}
					total={result?.total}
					loading={loading}
					ariaLabel="Audit log pages"
					onPageChange={setPage}
				/>
			</div>
		</div>
	);
}

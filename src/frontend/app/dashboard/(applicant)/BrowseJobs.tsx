"use client"
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getJobsPage, type Job } from "@/utils/jobs";
import { getVisiblePages } from "@/utils/pagination";
import PageHeader from "@/components/dashboard/PageHeader";
import FilterBar from "@/components/dashboard/applicant/Filterbar";
import JobGrid from "@/components/dashboard/applicant/JobGrid";

const PAGE_LIMIT = 12;
const JOB_QUERY_KEYS = [
	"page",
	"q",
	"location",
	"employmentType",
	"workArrangement",
	"salaryMin",
	"salaryMax",
	"dateFrom",
	"dateTo",
	"sortBy",
	"order",
] as const;

type BrowseJobsProps = {
	initialJobs: Job[];
	initialError?: string;
};

export default function BrowseJobsPage({ initialJobs, initialError = "" }: BrowseJobsProps)
{
	const searchParams = useSearchParams();
	const pathname = usePathname();
	const router = useRouter();
	const queryString = searchParams.toString();
	const [jobs, setJobs] = useState(initialJobs);
	const [total, setTotal] = useState(initialJobs.length);
	const [totalPages, setTotalPages] = useState(Math.max(1, Math.ceil(initialJobs.length / PAGE_LIMIT)));
	const [loading, setLoading] = useState(Boolean(queryString));
	const [error, setError] = useState(initialError);
	const page = Math.max(1, Number(searchParams.get("page")) || 1);

	useEffect(() => {
		let cancelled = false;
		const currentParams = new URLSearchParams(queryString);
		const params = new URLSearchParams();
		for (const key of JOB_QUERY_KEYS) {
			const value = currentParams.get(key);
			if (value) params.set(key, value);
		}
		params.set("limit", String(PAGE_LIMIT));
		const requestedPage = Math.max(1, Number(currentParams.get("page")) || 1);

		const timer = window.setTimeout(async () => {
			setLoading(true);
			try {
				const result = await getJobsPage(params, { auth: true });
				if (cancelled) return;
				const lastPage = Math.max(1, result.totalPages);
				if (requestedPage > lastPage) {
					const corrected = new URLSearchParams(currentParams);
					corrected.set("page", String(lastPage));
					router.replace(`${pathname}?${corrected.toString()}`);
					return;
				}
				setJobs(result.items);
				setTotal(result.total);
				setTotalPages(lastPage);
				setError("");
			} catch (err) {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "Could not load jobs.");
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		}, currentParams.has("q") ? 250 : 0);

		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [pathname, queryString, router]);

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Browse jobs"
				subtitle={error ? "" : `${total} available`}
			/>
			<div className="mb-6">
				<FilterBar />
			</div>
			<div className="flex-1 min-h-0 overflow-y-auto">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading jobs...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : jobs.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No jobs found.</p>
				) : (
					<JobGrid jobs={jobs} />
				)}
			</div>
			{totalPages > 1 && (
				<nav aria-label="Job results pages" className="flex items-center justify-center gap-4 border-t border-[#EDEDED] pt-4">
					<button
						type="button"
						disabled={page <= 1 || loading}
						onClick={() => {
							const params = new URLSearchParams(queryString);
							params.set("page", String(page - 1));
							router.replace(`${pathname}?${params.toString()}`);
						}}
						className="rounded-[10px] border border-[#E5E5E5] px-4 py-2 text-sm font-medium disabled:opacity-40"
					>
						Previous
					</button>
					<span className="text-sm text-[#1A1A1A]/70">Page {page} of {totalPages}</span>
					{getVisiblePages(page, totalPages).map((pageNumber, index, pages) => (
						<span key={pageNumber} className="flex items-center gap-4">
							{index > 0 && pages[index - 1] < pageNumber - 1 && (
								<span aria-hidden="true" className="text-sm text-[#1A1A1A]/50">…</span>
							)}
							<button
								type="button"
								aria-current={pageNumber === page ? "page" : undefined}
								onClick={() => {
									const params = new URLSearchParams(queryString);
									params.set("page", String(pageNumber));
									router.replace(`${pathname}?${params.toString()}`);
								}}
								className={`h-9 min-w-9 rounded-[10px] px-2 text-sm font-medium ${
									pageNumber === page ? "bg-[#1A1A1A] text-white" : "border border-[#E5E5E5]"
								}`}
							>
								{pageNumber}
							</button>
						</span>
					))}
					<button
						type="button"
						disabled={page >= totalPages || loading}
						onClick={() => {
							const params = new URLSearchParams(queryString);
							params.set("page", String(page + 1));
							router.replace(`${pathname}?${params.toString()}`);
						}}
						className="rounded-[10px] border border-[#E5E5E5] px-4 py-2 text-sm font-medium disabled:opacity-40"
					>
						Next
					</button>
				</nav>
			)}
		</div>
	);
}

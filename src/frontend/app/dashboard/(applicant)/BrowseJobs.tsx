"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getJobsPage, getPostedDateFrom, type Job } from "@/utils/jobs";
import { buildCleanSearchParams } from "@/utils/pagination";
import { useSocket } from "@/hooks/useSocket";
import PageHeader from "@/components/dashboard/PageHeader";
import JobFilterBar from "@/components/dashboard/JobFilterBar";
import JobGrid from "@/components/dashboard/applicant/JobGrid";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import Pagination from "@/components/ui/Pagination";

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

export default function BrowseJobsPage({ initialJobs, initialError = "" }: BrowseJobsProps) {
	const searchParams = useSearchParams();
	const pathname = usePathname();
	const router = useRouter();
	const { onSocketEvent } = useSocket();
	const queryString = searchParams.toString();
	const [jobs, setJobs] = useState<Job[]>(() => initialJobs.slice(0, PAGE_LIMIT));
	const [total, setTotal] = useState(initialJobs.length);
	const [totalPages, setTotalPages] = useState(Math.max(1, Math.ceil(initialJobs.length / PAGE_LIMIT)));
	const [loading, setLoading] = useState(Boolean(queryString));
	const [error, setError] = useState(initialError);
	const requestId = useRef(0);
	const initializedRef = useRef(false);
	const page = Math.max(1, Number(searchParams.get("page")) || 1);

	const loadJobs = useCallback(
		async (isCurrent: () => boolean = () => true, showLoading = true) => {
			const currentParams = new URLSearchParams(queryString);
			const { params, validationError } = buildCleanSearchParams(currentParams, JOB_QUERY_KEYS);
			if (validationError) {
				setError(validationError);
				setLoading(false);
				return;
			}

			const postedDateFrom = getPostedDateFrom(currentParams.get("posted"));
			if (postedDateFrom) {
				params.set("dateFrom", postedDateFrom);
				params.delete("dateTo");
			}

			params.set("limit", String(PAGE_LIMIT));
			const requestedPage = Math.max(1, Number(currentParams.get("page")) || 1);
			const currentRequest = ++requestId.current;
			if (showLoading) setLoading(true);
			try {
				const result = await getJobsPage(params, { auth: true });
				if (!isCurrent() || currentRequest !== requestId.current) return;
				const lastPage = Math.max(1, result.totalPages);
				if (requestedPage > lastPage) {
					const corrected = new URLSearchParams(currentParams);
					if (lastPage <= 1) corrected.delete("page");
					else corrected.set("page", String(lastPage));
					const qs = corrected.toString();
					router.replace(qs ? `${pathname}?${qs}` : pathname);
					return;
				}
				setJobs(result.items);
				setTotal(result.total);
				setTotalPages(lastPage);
				setError("");
			} catch (err) {
				if (isCurrent() && currentRequest === requestId.current) {
					setError(err instanceof Error ? err.message : "Could not load jobs.");
				}
			} finally {
				if (isCurrent() && currentRequest === requestId.current) setLoading(false);
			}
		},
		[pathname, queryString, router],
	);

	useEffect(() => {
		if (!initializedRef.current) {
			initializedRef.current = true;
			if (!queryString && !initialError) return;
		}
		let active = true;
		const currentParams = new URLSearchParams(queryString);
		const hasTextSearch = Boolean(currentParams.get("q") || currentParams.get("location"));
		const timer = window.setTimeout(
			() => void loadJobs(() => active, true),
			hasTextSearch ? 250 : 0,
		);
		return () => {
			active = false;
			window.clearTimeout(timer);
		};
	}, [initialError, loadJobs, queryString]);

	useEffect(() => {
		const offCreated = onSocketEvent("job:created", () => void loadJobs(() => true, false));
		const offUpdated = onSocketEvent("job:updated", () => void loadJobs(() => true, false));
		const offDeleted = onSocketEvent("job:deleted", () => void loadJobs(() => true, false));
		return () => {
			offCreated();
			offUpdated();
			offDeleted();
		};
	}, [loadJobs, onSocketEvent]);

	function goToPage(nextPage: number) {
		const params = new URLSearchParams(queryString);
		if (nextPage <= 1) params.delete("page");
		else params.set("page", String(nextPage));
		const qs = params.toString();
		router.replace(qs ? `${pathname}?${qs}` : pathname);
	}

	return (
		<div className="h-full flex flex-col text-primary-dark">
			<PageHeader
				title="Browse jobs"
				subtitle={error ? "" : `Available: ${total}`}
			/>
			<JobFilterBar view="browse" />
			<div className="flex-1 min-h-0 overflow-y-auto">
				{loading ? (
					<FeedbackMessage kind="info">Loading jobs...</FeedbackMessage>
				) : error ? (
					<FeedbackMessage>{error}</FeedbackMessage>
				) : jobs.length === 0 ? (
					<EmptyState title="No jobs found." />
				) : (
					<JobGrid jobs={jobs} />
				)}
			</div>
			<Pagination
				page={page}
				totalPages={totalPages}
				total={total}
				loading={loading}
				ariaLabel="Job results pages"
				onPageChange={goToPage}
			/>
		</div>
	);
}

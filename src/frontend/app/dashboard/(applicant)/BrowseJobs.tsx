"use client"
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getJobs, type Job } from "@/utils/jobs";
import { useSocket } from "@/hooks/useSocket";
import PageHeader from "@/components/dashboard/PageHeader";
import FilterBar from "@/components/dashboard/applicant/Filterbar";
import JobGrid from "@/components/dashboard/applicant/JobGrid";

function parseSalaryParam(raw: string | null): number | null {
	if (raw === null || raw.trim() === "") return null;
	const num = Number(raw);
	return Number.isFinite(num) && num >= 0 ? num : null;
}

type BrowseJobsProps = {
	initialJobs: Job[];
	initialError?: string;
};

export default function BrowseJobsPage({ initialJobs, initialError = "" }: BrowseJobsProps)
{
	const searchParams = useSearchParams();
	const { onSocketEvent } = useSocket();
	const [jobs, setJobs] = useState(initialJobs);
	const [error, setError] = useState(initialError);
	const requestId = useRef(0);

	const refreshJobs = useCallback(async () => {
		const request = ++requestId.current;
		try {
			const freshJobs = await getJobs({ auth: true });
			if (request !== requestId.current) return;
			setJobs(freshJobs);
			setError("");
		} catch (err) {
			if (request !== requestId.current) return;
			setError(err instanceof Error ? err.message : "Could not refresh jobs.");
		}
	}, []);

	useEffect(() => {
		const offCreated = onSocketEvent("job:created", () => void refreshJobs());
		const offUpdated = onSocketEvent("job:updated", () => void refreshJobs());
		const offDeleted = onSocketEvent("job:deleted", () => void refreshJobs());
		return () => {
			offCreated();
			offUpdated();
			offDeleted();
		};
	}, [onSocketEvent, refreshJobs]);

	const city = searchParams.get("city");
	const type = searchParams.get("type");
	const minSalary = parseSalaryParam(searchParams.get("min"));
	const maxSalary = parseSalaryParam(searchParams.get("max"));
	const invalidSalaryRange = minSalary !== null && maxSalary !== null && minSalary > maxSalary;

	const filtered = invalidSalaryRange
		? []
		: jobs.filter((job) => {
			if (city && job.location !== city) return false;
			if (type && job.employmentType !== type) return false;
			if (minSalary !== null || maxSalary !== null) {
				if (job.salaryMin === null && job.salaryMax === null) return false;
				const jobMax = job.salaryMax ?? job.salaryMin!;
				const jobMin = job.salaryMin ?? job.salaryMax!;
				if (minSalary !== null && jobMax < minSalary) return false;
				if (maxSalary !== null && jobMin > maxSalary) return false;
			}
			return true;
		});

	const cities = [...new Set(jobs.map((j) => j.location).filter((l): l is string => l !== null))];
	const types = [...new Set(jobs.map((j) => j.employmentType).filter((t): t is string => t !== null))];

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Browse jobs"
				subtitle={error ? "" : `Available: ${filtered.length}`}
			/>
			<div className="mb-6">
				<FilterBar cities={cities} types={types} />
			</div>
			<div className="flex-1 min-h-0 overflow-y-auto">
				{error ? (
					<p className="text-red-600">{error}</p>
				) : invalidSalaryRange ? (
					<p className="text-[#1A1A1A]/70">Min salary cannot exceed max salary.</p>
				) : filtered.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No jobs found.</p>
				) : (
					<JobGrid jobs={filtered} />
				)}
			</div>
		</div>
	);
}

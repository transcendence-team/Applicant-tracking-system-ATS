"use client"
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getJobs, type Job } from "@/utils/jobs";
import PageHeader from "@/components/dashboard/PageHeader";
import FilterBar from "@/components/dashboard/Filterbar";
import JobGrid from "@/components/dashboard/JobGrid";

export default function BrowseJobs() {
	const searchParams = useSearchParams();
	const [jobs, setJobs] = useState<Job[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;

		getJobs()
			.then((data) => { if (!cancelled) setJobs(data); })
			.catch((e) => {
				console.error(e);
				if (!cancelled) setError("Could not load jobs. Please try again later.");
			})
			.finally(() => { if (!cancelled) setLoading(false); });

		return () => { cancelled = true; };
	}, []);

	const city = searchParams.get("city");
	const type = searchParams.get("type");
	const min = searchParams.get("min");
	const max = searchParams.get("max");

	const filtered = jobs.filter((job) =>
		(!city || job.location === city) &&
		(!type || job.employmentType === type) &&
		(!min || (job.salaryMax ?? job.salaryMin ?? -1) >= Number(min)) &&
		(!max || (job.salaryMin ?? job.salaryMax ?? Infinity) <= Number(max))
	);

	const cities = [...new Set(jobs.map((j) => j.location).filter((l): l is string => l !== null))];
	const types = [...new Set(jobs.map((j) => j.employmentType).filter((t): t is string => t !== null))];

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Browse jobs"
				subtitle={loading ? "Loading..." : error ? "" : `Available: ${filtered.length}`}
			/>
			<div className="mb-6">
				<FilterBar cities={cities} types={types} />
			</div>
			<div className="flex-1 min-h-0 overflow-y-auto">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading jobs...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : filtered.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No jobs found.</p>
				) : (
					<JobGrid jobs={filtered} />
				)}
			</div>
		</div>
	);
}

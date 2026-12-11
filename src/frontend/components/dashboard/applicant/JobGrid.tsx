"use client"
import { useState } from "react";
import JobDetails from "./JobDetails";
import JobCard from "./JobCard";
import type { Job } from "@/utils/jobs";

export default function JobGrid({ jobs }: { jobs: Job[] }) {
	const [selectedJob, setSelectedJob] = useState<Job | null>(null);

	return (
		<>
			<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
				{jobs.map((job) => (
					<JobCard key={job.id} job={job} onSelect={setSelectedJob} />
				))}
			</div>

			{selectedJob && (
				<JobDetails job={selectedJob} onClose={() => setSelectedJob(null)} />
			)}
		</>
	);
}
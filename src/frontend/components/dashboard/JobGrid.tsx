"use client";
import { useState } from "react";
import JobDetails from "./JobDetails";
import JobCard from "./JobCard";
import type { ApplicationItem, UploadedResume } from "@/utils/applications";
import type { Job } from "@/utils/jobs";

export default function JobGrid({
	jobs,
	applicationsByJobId,
	knownResumes,
	onApplied,
}: {
	jobs: Job[];
	applicationsByJobId?: Map<number, ApplicationItem>;
	knownResumes?: UploadedResume[];
	onApplied?: (application: ApplicationItem, resume: UploadedResume) => void;
}) {
	const [selectedJob, setSelectedJob] = useState<Job | null>(null);

	return (
		<>
			<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
				{jobs.map((job) => (
					<JobCard
						key={job.id}
						job={job}
						application={applicationsByJobId?.get(job.id)}
						onSelect={setSelectedJob}
					/>
				))}
			</div>

			{selectedJob && (
				<JobDetails
					job={selectedJob}
					existingApplication={applicationsByJobId?.get(selectedJob.id)}
					knownResumes={knownResumes}
					onApplied={onApplied}
					onClose={() => setSelectedJob(null)}
				/>
			)}
		</>
	);
}

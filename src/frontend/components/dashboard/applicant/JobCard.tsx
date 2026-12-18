import Button from "@/components/ui/Button";
import JobTags from "@/components/dashboard/JobTags";
import { formatSalary, type Job } from "@/utils/jobs";

type JobCardProps = {
	job: Job;
	selected: boolean;
	onSelect: (job: Job) => void;
};

export default function JobCard({ job, selected, onSelect }: JobCardProps) {
	return (
		<div
			data-selected={selected}
			className="w-full p-5 rounded-[20px] bg-white inset-ring inset-ring-primary/20 transition-colors hover:bg-primary-light focus-within:bg-primary-light data-[selected=true]:bg-primary-light flex flex-col gap-3"
		>
			<div className="min-w-0">
				<h3 className="text-xl font-semibold truncate">{job.title}</h3>
				<p className="text-xs text-primary-dark/75 truncate">
					{job.location}
				</p>
			</div>

			<JobTags job={job} />

			<div className="mt-auto flex items-center justify-between gap-2">
				<span className="text-xs font-light">{formatSalary(job.salaryMin, job.salaryMax)}</span>
				<Button type="button" size="xs" onClick={() => onSelect(job)}>
					view more
				</Button>
			</div>
		</div>
	);
}

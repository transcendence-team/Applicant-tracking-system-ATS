import Tag from "@/components/ui/Tag";
import { formatEmploymentType, workArrangementLabels, formatSalary, type Job } from "@/utils/jobs";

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

			{(job.employmentType || job.workArrangement) && (
				<div className="flex flex-wrap gap-2">
					{job.employmentType && <Tag>{formatEmploymentType(job.employmentType)}</Tag>}
					{job.workArrangement && <Tag>{workArrangementLabels[job.workArrangement]}</Tag>}
				</div>
			)}

			<div className="mt-auto flex items-center justify-between gap-2">
				<span className="text-xs font-light">{formatSalary(job.salaryMin, job.salaryMax)}</span>
				<button
					onClick={() => onSelect(job)}
					className="px-4 py-1 rounded-[10px] primary-action text-xs font-medium cursor-pointer"
				>
					view more
				</button>
			</div>
		</div>
	);
}

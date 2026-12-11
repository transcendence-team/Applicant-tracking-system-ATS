import Tag from "@/components/dashboard/Tag";
import { formatEmploymentType, workArrangementLabels, formatPostedDate, formatSalary, type Job } from "@/utils/jobs";

export default function JobCard({ job, onSelect }: { job: Job; onSelect: (job: Job) => void }) {
	return (
		<div className="w-full p-5 rounded-[20px] bg-[#EDEDED] flex flex-col gap-3">
			<div className="min-w-0">
				<h3 className="text-xl font-semibold truncate">{job.title}</h3>
				<p className="text-xs text-[#1A1A1A]/70 truncate">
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
					className="px-4 py-1 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium hover:bg-black cursor-pointer"
				>
					view more
				</button>
			</div>
		</div>
	);
}
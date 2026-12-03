import Tag from "@/components/dashboard/Tag";
import { statusBadgeStyle, type ApplicationItem } from "@/utils/applications";
import { formatEmploymentType, formatPostedDate, formatSalary, type Job } from "@/utils/jobs";

export default function JobCard({
	job,
	application,
	onSelect,
}: {
	job: Job;
	application?: ApplicationItem;
	onSelect: (job: Job) => void;
}) {
	return (
		<div className="w-full p-5 rounded-[20px] bg-[#EDEDED] flex flex-col gap-3">
			<div className="min-w-0">
				<div className="flex items-start justify-between gap-2">
					<h3 className="text-xl font-semibold truncate">{job.title}</h3>
					{application && (
						<span
							className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeStyle(
								application.status.name
							)}`}
						>
							{application.status.name}
						</span>
					)}
				</div>
				<p className="text-xs text-[#1A1A1A]/70 truncate">
					{[job.location ?? "Location flexible", formatPostedDate(job)].join(" · ")}
				</p>
			</div>

			{job.employmentType && (
				<div className="flex flex-wrap gap-2">
					<Tag>{formatEmploymentType(job.employmentType)}</Tag>
				</div>
			)}

			<div className="mt-auto flex items-center justify-between gap-2 pt-1">
				<span className="text-xs font-light">{formatSalary(job.salaryMin, job.salaryMax)}</span>
				<button
					type="button"
					onClick={() => onSelect(job)}
					className="px-4 py-1.5 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium hover:bg-black cursor-pointer"
				>
					{application ? "View status" : "View & apply"}
				</button>
			</div>
		</div>
	);
}

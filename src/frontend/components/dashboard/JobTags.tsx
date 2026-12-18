import Badge from "@/components/ui/Badge";
import { formatEmploymentType, workArrangementLabels, type Job } from "@/utils/jobs";

type JobTagsProps = {
	job: Pick<Job, "employmentType" | "workArrangement">;
	compact?: boolean;
	className?: string;
	children?: React.ReactNode;
};

export default function JobTags({ job, compact, className = "", children }: JobTagsProps) {
	if (!job.employmentType && !job.workArrangement && !children) return null;
	const tone = compact ? "outline" : "primary";

	return (
		<div className={`flex flex-wrap items-center gap-2 ${className}`}>
			{job.employmentType && (
				<Badge tone={tone}>
					{formatEmploymentType(job.employmentType)}
				</Badge>
			)}
			{job.workArrangement && <Badge tone={tone}>{workArrangementLabels[job.workArrangement]}</Badge>}
			{children}
		</div>
	);
}

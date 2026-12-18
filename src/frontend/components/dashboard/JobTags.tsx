import Tag from "@/components/ui/Tag";
import { formatEmploymentType, workArrangementLabels, type Job } from "@/utils/jobs";

type JobTagsProps = {
	job: Pick<Job, "employmentType" | "workArrangement">;
	compact?: boolean;
	className?: string;
	children?: React.ReactNode;
};

export default function JobTags({ job, compact, className = "", children }: JobTagsProps) {
	if (!job.employmentType && !job.workArrangement && !children) return null;
	const variant = compact ? "compact" : "default";

	return (
		<div className={`flex flex-wrap items-center gap-2 ${className}`}>
			{job.employmentType && (
				<Tag variant={variant}>
					{compact ? job.employmentType.replaceAll("_", " ") : formatEmploymentType(job.employmentType)}
				</Tag>
			)}
			{job.workArrangement && <Tag variant={variant}>{workArrangementLabels[job.workArrangement]}</Tag>}
			{children}
		</div>
	);
}

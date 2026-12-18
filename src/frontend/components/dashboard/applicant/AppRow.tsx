import type { Application } from "@/utils/applications";
import Button from "@/components/ui/Button";
import { formatDate } from "@/utils/formatDate";
import JobTags from "@/components/dashboard/JobTags";
import AppProgress from "./AppProgress";

type AppRowProps = {
	application: Application;
	withdrawing?: boolean;
	onWithdraw?: (application: Application) => void;
};

export default function AppRow({ application, withdrawing = false, onWithdraw }: AppRowProps) {
	return (
		<div className="flex flex-col gap-5 rounded-[14px] bg-primary-light p-5 lg:flex-row lg:items-center lg:justify-between">
			<div className="min-w-0">
				<h3 className="text-lg font-semibold text-primary-dark">{application.jobTitle}</h3>

				<p className="mt-1 text-xs text-primary-dark/70">
					{application.location ?? "Location not specified"}
				</p>

				<JobTags job={application} compact className="mt-2">
					<span className="text-xs text-primary-dark/70">Applied <time dateTime={application.appliedAt}>{formatDate(application.appliedAt)}</time></span>

					{!application.isTerminal && onWithdraw && (
						<Button
							type="button"
							disabled={withdrawing}
							onClick={() => onWithdraw(application)}
							variant="dangerLink"
						>
							{withdrawing ? "Withdrawing..." : "Withdraw"}
						</Button>
					)}
				</JobTags>
			</div>

			<div className="w-full lg:w-[65%]">
				<AppProgress stage={application.stage} outcome={application.outcome} statusName={application.statusName} />
			</div>
		</div>
	);
}

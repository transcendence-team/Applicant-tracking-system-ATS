import type { Application } from "@/utils/applications";
import { workArrangementLabels } from "@/utils/jobs";
import AppProgress from "./AppProgress";

type AppRowProps = {
	application: Application;
	withdrawing?: boolean;
	onWithdraw?: (application: Application) => void;
};

export default function AppRow({ application, withdrawing = false, onWithdraw }: AppRowProps) {
	const appliedDate = new Date(application.appliedAt).toLocaleDateString(
		"en-GB",
		{ day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" },
	);

	return (
		<div className="flex flex-col gap-5 rounded-[14px] bg-primary-light p-5 lg:flex-row lg:items-center lg:justify-between">
			<div className="min-w-0">
				<h3 className="text-lg font-semibold text-primary-dark">{application.jobTitle}</h3>

				<p className="mt-1 text-xs text-primary-dark/70">
					{application.location ?? "Location not specified"}
				</p>

				<div className="mt-2 flex flex-wrap items-center gap-2">
					{application.employmentType && (
						<span className="rounded-[10px] border border-primary/20 bg-white px-3 py-1 text-[10px] font-medium text-primary">
							{application.employmentType.replaceAll("_", " ")}
						</span>
					)}

					{application.workArrangement && (
						<span className="rounded-[10px] border border-primary/20 bg-white px-3 py-1 text-[10px] font-medium text-primary">
							{workArrangementLabels[application.workArrangement]}
						</span>
					)}

					<span className="text-xs text-primary-dark/70">Applied {appliedDate}</span>

					{!application.isTerminal && onWithdraw && (
						<button
							type="button"
							disabled={withdrawing}
							onClick={() => onWithdraw(application)}
							className="text-xs font-medium text-red-600 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
						>
							{withdrawing ? "Withdrawing..." : "Withdraw"}
						</button>
					)}
				</div>
			</div>

			<div className="w-full lg:w-[65%]">
				<AppProgress stage={application.stage} outcome={application.outcome} statusName={application.statusName} />
			</div>
		</div>
	);
}

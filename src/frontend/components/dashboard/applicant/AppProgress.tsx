
import type { ApplicationOutcome } from "@/utils/applications";

type AppProgressProps = {
	stage: 0 | 1 | 2;
	outcome: ApplicationOutcome;
	statusName?: string;
};

const steps = ["Received", "AI analysis", "Interview", "Decision"];

export default function AppProgress({ stage, outcome, statusName }: AppProgressProps) {
	const decisionStyles: Record<ApplicationOutcome, string> = {
		pending: "bg-white text-primary-dark/70 inset-ring inset-ring-primary/20",
		rejected: "bg-red-100 text-red-800",
		approved: "bg-emerald-100 text-emerald-800",
		withdrawn: "bg-primary-dark/75 text-white",
	};

	return (
		<div className="flex w-full items-center">
			{steps.map((step, index) => {
				const isDecision = index === 3;
				const isReached = index <= stage;

				const stepStyle = isDecision
					? decisionStyles[outcome]
					: isReached
						? "bg-primary text-white"
						: "bg-white text-primary-dark/70 inset-ring inset-ring-primary/20";
				const label = isDecision
					? outcome === "pending"
						? "Pending"
						: statusName || outcome.charAt(0).toUpperCase() + outcome.slice(1)
					: step;

				return (
					<div className="flex min-w-0 flex-1 items-center" key={step}>
						<div className={`flex h-12 w-full items-center justify-center rounded-[14px] px-2 text-xs font-semibold sm:text-sm ${stepStyle}`}>
							{label}
						</div>

						{index !== steps.length - 1 && (
							<div className={`h-[2px] w-3 shrink-0 sm:w-6 ${index < stage ? "bg-primary" : "bg-primary/20"}`} />
						)}
					</div>
				);
			})}
		</div>
	);
}

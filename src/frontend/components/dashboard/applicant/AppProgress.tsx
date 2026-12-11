
type AppProgressProps = {
	stage: 0 | 1 | 2;
	outcome: "pending" | "approved" | "rejected";
};

const steps = ["Received", "AI analysis", "Interview", "Decision"];

export default function AppProgress({stage, outcome}: AppProgressProps)
{
	const decisionStyles = {
	pending: "bg-[#D9D9D9] text-[#1A1A1A]/20",
	rejected: "bg-[#ff0000] text-white",
	approved: "bg-[#00ff00] text-[#1A1A1A]" };

	return (
	<div className="flex w-full items-center">
		{steps.map((step, index) => {
		const isDecision = index === 3;
		const isReached = index <= stage;

		const stepStyle = isDecision ? decisionStyles[outcome] : isReached ? "bg-[#1A1A1A] text-white" : "bg-[#D9D9D9] text-[#1A1A1A]/20";
		const label = isDecision ? outcome.charAt(0).toUpperCase() + outcome.slice(1) : step;

		return (
		<div className="flex min-w-0 flex-1 items-center" key={step}>
			<div className={`flex h-12 w-full items-center justify-center rounded-[14px] px-2 text-xs font-semibold sm:text-sm ${stepStyle}`}>
				{label}
			</div>

			{index !== steps.length - 1 && (
				<div className={`h-[2px] w-3 shrink-0 sm:w-6
				${index < stage ? "bg-[#1A1A1A]" : "bg-[#D9D9D9]"}`}/>)}
		</div> ); })}
	</div>
	);
}

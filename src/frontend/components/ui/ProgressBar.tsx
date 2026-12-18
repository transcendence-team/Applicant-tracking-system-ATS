type ProgressBarProps = {
	label: string;
	value: number;
	compact?: boolean;
	className?: string;
};

export default function ProgressBar({ label, value, compact, className = "" }: ProgressBarProps) {
	const percent = Math.max(0, Math.min(100, Math.round(value)));

	return (
		<div className={`flex gap-1 text-xs text-primary-dark/75 ${compact ? "flex-col-reverse" : "flex-col"} ${className}`}>
			<div className="flex justify-between">
				<span className={compact ? "sr-only" : undefined}>{label}</span>
				<span>{percent}%</span>
			</div>
			<div
				role="progressbar"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent}
				className={`w-full overflow-hidden rounded-full bg-primary-light ${compact ? "h-1.5" : "h-2"}`}
			>
				<div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
			</div>
		</div>
	);
}

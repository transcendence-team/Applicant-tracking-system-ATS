import { useId } from "react";

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
	label: string;
	hint?: string;
	compact?: boolean;
	showLabel?: boolean;
};

export default function Input({ label, hint, required, id, className = "", compact, showLabel = !compact, ...props }: InputProps) {
	const generatedId = useId();
	const inputId = id ?? props.name ?? generatedId;
	const styles = compact
		? "h-11 rounded-xl border border-primary/25 bg-white text-sm transition-colors focus:border-primary disabled:opacity-60"
		: "h-[60px] rounded-[14px] bg-primary-light text-lg focus:ring-2 focus:ring-primary disabled:text-primary-dark/50";

	return (
		<div className="flex min-w-0 flex-col gap-1">
			<label htmlFor={inputId} className={showLabel ? `font-semibold ${compact ? "text-sm" : "text-base"}` : "sr-only"}>
				{label}{required && <span aria-hidden="true" className="text-red-600"> *</span>}
			</label>
			<input
				className={`w-full px-4 text-primary-dark outline-none disabled:cursor-not-allowed ${styles} ${className}`}
				id={inputId}
				required={required}
				{...props}
			/>
			{hint && <p className="text-xs text-primary-dark/70">{hint}</p>}
		</div>
	);
}

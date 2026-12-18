import { useId } from "react";

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
	label: React.ReactNode;
	compact?: boolean;
};

export default function Textarea({ label, compact, id, className = "", ...props }: TextareaProps) {
	const generatedId = useId();
	const inputId = id ?? props.name ?? generatedId;
	const styles = compact ? "rounded-xl p-3 text-sm" : "rounded-[14px] p-4 text-lg";

	return (
		<div className={`flex min-w-0 flex-col gap-1 ${className}`}>
			<label htmlFor={inputId} className={`font-semibold ${compact ? "text-sm" : "text-base"}`}>{label}</label>
			<textarea
				id={inputId}
				className={`w-full bg-primary-light outline-none focus:ring-2 focus:ring-primary ${styles}`}
				{...props}
			/>
		</div>
	);
}

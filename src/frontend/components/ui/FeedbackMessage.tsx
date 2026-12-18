export type Feedback = { kind: "success" | "error"; message: string };

type FeedbackProps = {
	kind?: "success" | "error" | "info";
	children?: React.ReactNode;
	className?: string;
	onDismiss?: () => void;
};

const colors = {
	error: "text-red-600",
	success: "text-emerald-700",
	info: "text-primary-dark/75",
};

export default function FeedbackMessage({ kind = "error", children, onDismiss, className = "" }: FeedbackProps) {
	if (!children) return null;
	if (onDismiss) {
		return (
			<div className={`flex items-center justify-between gap-3 rounded-xl border border-primary/15 bg-white px-4 py-2 ${className}`}>
				<div role={kind === "error" ? "alert" : "status"} className={`flex min-w-0 flex-wrap items-center gap-2 text-sm [overflow-wrap:anywhere] ${colors[kind]}`}>
					{children}
				</div>
				<button type="button" aria-label="Dismiss notice" onClick={onDismiss} className="secondary-action size-8 shrink-0 cursor-pointer rounded-full">×</button>
			</div>
		);
	}
	return (
		<p role={kind === "error" ? "alert" : "status"} className={`text-sm ${colors[kind]} ${className}`}>
			{children}
		</p>
	);
}

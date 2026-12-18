export type Feedback = { kind: "success" | "error"; message: string };

type FeedbackProps = {
	kind?: "success" | "error" | "info";
	children?: React.ReactNode;
	className?: string;
};

const colors = {
	error: "text-red-600",
	success: "text-emerald-700",
	info: "text-primary-dark/75",
};

export default function FeedbackMessage({ kind = "error", children, className = "" }: FeedbackProps) {
	if (!children) return null;
	return (
		<p role={kind === "error" ? "alert" : "status"} className={`text-sm ${colors[kind]} ${className}`}>
			{children}
		</p>
	);
}

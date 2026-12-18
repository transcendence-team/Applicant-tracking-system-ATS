type EmptyStateProps = {
	title: string;
	description?: string;
	children?: React.ReactNode;
	bordered?: boolean;
};

export default function EmptyState({ title, description, children, bordered }: EmptyStateProps) {
	if (!bordered && !description && !children) return <p role="status" className="text-primary-dark/75">{title}</p>;

	return (
		<div className={`flex flex-col items-center text-center ${bordered ? "rounded-[24px] border border-primary/15 bg-white p-10" : "py-16"}`}>
			<h2 className={`font-semibold text-primary-dark ${bordered ? "text-lg" : "text-xl"}`}>{title}</h2>
			{description && <p className="mt-2 text-sm text-primary-dark/70">{description}</p>}
			{children}
		</div>
	);
}

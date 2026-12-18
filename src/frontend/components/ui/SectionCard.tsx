type SectionCardProps = {
	title: string;
	description?: React.ReactNode;
	action?: React.ReactNode;
	danger?: boolean;
	children: React.ReactNode;
};

export default function SectionCard({ title, description, action, danger, children }: SectionCardProps) {
	const colors = danger ? "border-red-200 bg-red-50/50" : "border-primary/20 bg-white";

	return (
		<section className={`min-w-0 space-y-4 rounded-[20px] border p-6 ${colors}`}>
			<header>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className={`text-lg font-bold ${danger ? "text-red-700" : "text-primary-dark"}`}>{title}</h2>
					{action}
				</div>
				{description && <p className="break-words text-sm text-primary-dark/70">{description}</p>}
			</header>
			{children}
		</section>
	);
}

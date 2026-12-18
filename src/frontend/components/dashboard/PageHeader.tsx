export default function PageHeader({
	title,
	subtitle,
	action,
}: {
	title: string;
	subtitle?: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="mb-6 pt-2 pb-4 border-b border-primary/15">
			<div className="lg:pr-[28rem]">
				<h1 className="font-bold text-2xl md:text-3xl text-primary-dark">{title}</h1>
				{subtitle && <p className="text-sm text-primary-dark/75 mt-0.5">{subtitle}</p>}
			</div>
			{action && <div className="mt-4 flex flex-wrap items-center gap-3">{action}</div>}
		</div>
	);
}

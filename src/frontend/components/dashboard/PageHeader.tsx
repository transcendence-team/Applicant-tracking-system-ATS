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
		<div className="mb-6 pt-2 pb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#EDEDED]">
			<div>
				<h1 className="font-bold text-2xl md:text-3xl text-[#1A1A1A]">{title}</h1>
				{subtitle && <p className="text-sm text-[#1A1A1A]/65 mt-0.5">{subtitle}</p>}
			</div>
			{action && <div className="flex items-center gap-3">{action}</div>}
		</div>
	);
}




export default function PageHeader({title, subtitle}: {title: string, subtitle?: string}) {
	return (
		<div className="mb-6 pt-6 pb-6 pl-6">
			<h1 className="font-bold text-2xl md:text-3xl">{title}</h1>
			{subtitle && <p className="text-xm">{subtitle}</p>}
		</div>
	)
}
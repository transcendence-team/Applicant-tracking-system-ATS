type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
	options: readonly { value: string | number; label: string }[];
	placeholder?: string;
};

export default function Select({ options, placeholder, className, ...props }: SelectProps) {
	return (
		<select
			className={className ?? "h-11 w-full rounded-xl bg-primary-light px-3 text-sm outline-none focus:ring-2 focus:ring-primary"}
			{...props}
		>
			{placeholder && <option value="">{placeholder}</option>}
			{options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
		</select>
	);
}

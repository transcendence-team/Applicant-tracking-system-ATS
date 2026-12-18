"use client";

type FilterTabsProps<T extends string> = {
	label: string;
	options: readonly { value: T; label: React.ReactNode }[];
	value: T;
	onChange: (value: T) => void;
	balanceRows?: boolean;
	compact?: boolean;
};

export default function FilterTabs<T extends string>({
	label, options, value, onChange, balanceRows = false, compact = false,
}: FilterTabsProps<T>) {
	return (
		<div className={balanceRows ? "@container w-full" : "max-w-full"}>
			<div
				role="group"
				aria-label={label}
				className={`inline-flex flex-wrap gap-1 rounded-2xl bg-primary-light p-1 ${balanceRows ? "@max-xl:w-full" : ""}`}
			>
				{options.map((option) => (
					<button
						key={option.value}
						type="button"
						aria-pressed={value === option.value}
						onClick={() => onChange(option.value)}
						className={`min-h-11 cursor-pointer rounded-xl text-sm font-medium text-primary-dark/75 transition-colors hover:text-primary focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-white md:min-h-10 ${
							balanceRows
								? "px-1 @max-xl:grow @max-xl:basis-[30%] @max-xl:text-[13px] @xl:px-4"
								: "px-3 md:px-4"
						} ${compact ? "@max-xl:min-h-9 @max-xl:px-1.5 @max-xl:text-xs" : ""}`}
					>
						{option.label}
					</button>
				))}
			</div>
		</div>
	);
}

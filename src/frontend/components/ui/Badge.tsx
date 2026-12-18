const tones = {
	primary: "border-primary/20 bg-primary-light text-primary-dark",
	outline: "border-primary/20 bg-white text-primary",
	neutral: "border-primary-dark/15 bg-primary-dark/5 text-primary-dark/80",
	success: "border-emerald-200 bg-emerald-50 text-emerald-800",
	warning: "border-amber-200 bg-amber-50 text-amber-800",
	danger: "border-red-200 bg-red-50 text-red-800",
};

export type BadgeTone = keyof typeof tones;

type BadgeProps = {
	children: React.ReactNode;
	tone?: BadgeTone;
};

export default function Badge({ children, tone = "primary" }: BadgeProps) {
	return (
		<span className={`inline-flex max-w-full items-center gap-1.5 rounded-[10px] border px-2.5 py-1 align-middle text-xs font-medium wrap-anywhere ${tones[tone]}`}>
			{children}
		</span>
	);
}

export function CountBadge({ count, max }: { count: number; max?: number }) {
	return (
		<span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-light px-1.5 text-xs font-semibold tabular-nums text-primary-dark">
			{max !== undefined && count > max ? `${max}+` : count}
		</span>
	);
}

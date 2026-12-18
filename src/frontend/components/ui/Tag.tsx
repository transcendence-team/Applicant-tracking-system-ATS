const variants = {
	default: "px-3 py-0.5 rounded-[10px] border-2 text-xs font-medium",
	compact: "px-3 py-1 rounded-[10px] border text-[10px] font-medium",
	badge: "px-2.5 py-0.5 rounded-full text-[11px] font-semibold border",
};

type TagProps = {
	children: React.ReactNode;
	variant?: keyof typeof variants;
	className?: string;
};

export default function Tag({ children, variant = "default", className }: TagProps) {
	const colors = variant === "compact" ? "border-primary/20 bg-white text-primary" : "border-primary/15 bg-primary-light text-primary";
	return <span className={`${variants[variant]} ${className ?? colors}`}>{children}</span>;
}

const variants = {
	dangerLink: "text-sm text-red-600 hover:underline",
	dangerOutline: "border border-primary/20 text-primary-dark enabled:hover:bg-red-50 enabled:hover:text-red-700",
	primary: "primary-action",
	secondary: "secondary-action",
	outline: "border border-primary/20 bg-white text-primary enabled:hover:bg-primary-light",
	danger: "bg-red-600 text-white enabled:hover:bg-red-700",
};

const sizes = {
	xs: "rounded-[10px] px-3.5 py-2 text-xs font-semibold",
	sm: "h-10 rounded-xl px-5 text-sm font-semibold",
	md: "h-11 rounded-[14px] px-4 text-sm font-semibold",
	lg: "h-12 rounded-[14px] px-6 font-semibold",
};

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: keyof typeof variants;
	size?: keyof typeof sizes;
};

export function buttonStyles(variant: keyof typeof variants, size: keyof typeof sizes) {
	const sizing = variant === "dangerLink" ? "" : sizes[size];
	return `inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${sizing} ${variants[variant]}`;
}

export default function Button({
	variant = "primary", size = "lg", className = "", ...props
}: ButtonProps) {
	return <button className={`${buttonStyles(variant, size)} ${className}`} {...props} />;
}

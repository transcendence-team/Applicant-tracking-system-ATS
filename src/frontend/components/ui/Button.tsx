

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: "primary" | "ghost";
};

export default function Button({ variant = "primary", className = "", ...props }: Props)
{
	const styles = variant === "primary"
			? "primary-action"
			: "bg-transparent text-primary enabled:hover:bg-primary-light disabled:opacity-50 disabled:cursor-not-allowed";
	return (
		<button
			className={`h-12 px-6 rounded-[14px] font-semibold cursor-pointer ${styles} ${className}`}
			{...props} />
	);
}

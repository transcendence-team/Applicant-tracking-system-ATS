

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: "primary" | "ghost";
};

export default function Button({ variant = "primary", className = "", ...props }: Props)
{
	const styles = variant === "primary"
			? "bg-[#1A1A1A] text-white hover:bg-black"
			: "bg-transparent text-[#1A1A1A] hover:bg-[#EDEDED]";
	return (
		<button
			className={`h-12 px-6 rounded-[14px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${styles} ${className}`}
			{...props} />
	);
}
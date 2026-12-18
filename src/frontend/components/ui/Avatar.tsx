import Image from "next/image";

type AvatarProps = {
	src?: string | null;
	initials: string;
	alt?: string;
	size?: "sm" | "lg";
};

export default function Avatar({ src, initials, alt = "", size = "sm" }: AvatarProps) {
	const pixels = size === "lg" ? 80 : 40;
	const styles = size === "lg" ? "size-20 text-2xl" : "size-8 sm:size-10 text-sm";

	return (
		<div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-semibold text-white ${styles}`}>
			{src ? (
				<Image src={src} alt={alt} width={pixels} height={pixels} unoptimized className="size-full object-cover" />
			) : initials}
		</div>
	);
}

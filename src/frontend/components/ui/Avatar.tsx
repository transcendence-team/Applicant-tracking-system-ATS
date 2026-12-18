"use client";

import Image from "next/image";
import { useUserAvatar } from "@/hooks/useAvatar";

const SIZE_CONFIG = {
	xs: { pixels: 24, styles: "size-6 text-[10px]" },
	sm: { pixels: 40, styles: "size-8 sm:size-10 text-sm" },
	lg: { pixels: 80, styles: "size-20 text-2xl" },
} as const;

type AvatarProps = {
	src?: string | null;
	userId?: string | null;
	initials: string;
	alt?: string;
	size?: keyof typeof SIZE_CONFIG;
};

export default function Avatar({ src, userId, initials, alt = "", size = "sm" }: AvatarProps) {
	const fetchedSrc = useUserAvatar(src === undefined ? userId : null);
	const resolvedSrc = src !== undefined ? src : fetchedSrc;
	const { pixels, styles } = SIZE_CONFIG[size];

	return (
		<div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-semibold text-white ${styles}`}>
			{resolvedSrc ? (
				<Image src={resolvedSrc} alt={alt} width={pixels} height={pixels} unoptimized className="size-full object-cover" />
			) : initials}
		</div>
	);
}

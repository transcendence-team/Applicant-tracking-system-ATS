"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchAvatar } from "@/utils/avatars";

type AvatarState = {
	userId: string;
	key: number;
	url: string | null;
};

export function useAvatar(userId: string | null | undefined) {
	const [refreshKey, setRefreshKey] = useState(0);
	const [avatar, setAvatar] = useState<AvatarState | null>(null);
	const [prevUserId, setPrevUserId] = useState(userId);

	if (prevUserId !== userId) {
		setPrevUserId(userId);
		setAvatar(null);
	}

	useEffect(() => {
		let cancelled = false;

		if (!userId) return;

		fetchAvatar()
			.then((blob) => {
				if (cancelled) return;
				const nextUrl = blob ? URL.createObjectURL(blob) : null;
				setAvatar({ userId, key: refreshKey, url: nextUrl });
			})
			.catch(() => {
				if (!cancelled) setAvatar({ userId, key: refreshKey, url: null });
			});

		return () => {
			cancelled = true;
		};
	}, [userId, refreshKey]);

	const activeUrl = avatar?.url ?? null;

	useEffect(() => {
		if (!activeUrl) return;
		return () => URL.revokeObjectURL(activeUrl);
	}, [activeUrl]);

	const refresh = useCallback(() => {
		setRefreshKey((key) => key + 1);
	}, []);

	const currentAvatar = userId && avatar?.userId === userId ? avatar.url : null;

	return {
		avatarUrl: currentAvatar,
		hasAvatar: currentAvatar !== null,
		loading: Boolean(userId) && (avatar?.userId !== userId || avatar?.key !== refreshKey),
		refresh,
	};
}

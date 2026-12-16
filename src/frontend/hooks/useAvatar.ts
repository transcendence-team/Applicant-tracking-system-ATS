"use client";

import { useEffect, useState } from "react";
import { fetchAvatar } from "@/utils/avatars";

export function useAvatar(enabled: boolean) {
	const [refreshKey, setRefreshKey] = useState(0);
	const [avatar, setAvatar] = useState<{ key: number; url: string | null } | null>(null);

	useEffect(() => {
		let cancelled = false;
		let objectUrl: string | null = null;

		if (!enabled) return;

		fetchAvatar()
			.then((blob) => {
				if (cancelled) return;
				if (blob) objectUrl = URL.createObjectURL(blob);
				setAvatar({ key: refreshKey, url: objectUrl });
			})
			.catch(() => {
				if (!cancelled) setAvatar({ key: refreshKey, url: null });
			});

		return () => {
			cancelled = true;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	}, [enabled, refreshKey]);

	const currentAvatar = enabled && avatar?.key === refreshKey ? avatar.url : null;

	return {
		avatarUrl: currentAvatar,
		hasAvatar: currentAvatar !== null,
		loading: enabled && avatar?.key !== refreshKey,
		refresh: () => setRefreshKey((key) => key + 1),
	};
}

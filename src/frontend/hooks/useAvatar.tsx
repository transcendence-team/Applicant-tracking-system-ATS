"use client";

import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { fetchAvatar } from "@/utils/avatars";
import { useCurrentUser } from "@/utils/UserContext";

type AvatarState = {
	userId: string;
	key: number;
	url: string | null;
};

type AvatarContextValue = {
	avatarUrl: string | null;
	hasAvatar: boolean;
	loading: boolean;
	refresh: () => void;
	clear: () => void;
};

const AvatarContext = createContext<AvatarContextValue | null>(null);

export function AvatarProvider({ children }: { children: ReactNode }) {
	const { user } = useCurrentUser();
	const userId = user?.id;
	const [refreshKey, setRefreshKey] = useState(0);
	const [avatar, setAvatar] = useState<AvatarState | null>(null);
	const [prevUserId, setPrevUserId] = useState(userId);
	const requestIdRef = useRef(0);

	if (prevUserId !== userId) {
		setPrevUserId(userId);
		setAvatar(null);
	}

	useEffect(() => {
		let cancelled = false;
		const requestId = ++requestIdRef.current;

		if (!userId) return;

		fetchAvatar()
			.then((blob) => {
				if (cancelled || requestIdRef.current !== requestId) return;
				const nextUrl = blob ? URL.createObjectURL(blob) : null;
				setAvatar({ userId, key: refreshKey, url: nextUrl });
			})
			.catch(() => {
				if (cancelled || requestIdRef.current !== requestId) return;
				setAvatar({ userId, key: refreshKey, url: null });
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

	const clear = useCallback(() => {
		requestIdRef.current += 1;
		setAvatar(userId ? { userId, key: refreshKey, url: null } : null);
	}, [userId, refreshKey]);

	const currentAvatar = userId && avatar?.userId === userId ? avatar.url : null;

	return (
		<AvatarContext.Provider
			value={{
				avatarUrl: currentAvatar,
				hasAvatar: currentAvatar !== null,
				loading: Boolean(userId) && (avatar?.userId !== userId || avatar?.key !== refreshKey),
				refresh,
				clear,
			}}
		>
			{children}
		</AvatarContext.Provider>
	);
}

export function useAvatar(): AvatarContextValue {
	const context = useContext(AvatarContext);
	if (!context) {
		throw new Error("useAvatar must be used within an AvatarProvider");
	}
	return context;
}

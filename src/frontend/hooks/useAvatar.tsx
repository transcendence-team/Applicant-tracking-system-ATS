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
import { fetchAvatar, fetchUserAvatar } from "@/utils/avatars";
import { useCurrentUser } from "@/utils/UserContext";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AvatarState = {
	userId: string;
	url: string | null;
};

type AvatarContextValue = {
	currentUserId: string | null;
	avatarUrl: string | null;
	hasAvatar: boolean;
	userAvatars: Record<string, string | null>;
	refresh: () => void;
	clear: () => void;
	requestUserAvatar: (userId: string) => void;
	invalidateUserAvatar: (userId: string) => void;
};

const AvatarContext = createContext<AvatarContextValue | null>(null);

export function AvatarProvider({ children }: { children: ReactNode }) {
	const { user } = useCurrentUser();
	const userId = user?.id ?? null;
	const normalizedCurrentUserId = userId ? userId.toLowerCase() : null;
	const [refreshKey, setRefreshKey] = useState(0);
	const [avatar, setAvatar] = useState<AvatarState | null>(null);
	const [userAvatars, setUserAvatars] = useState<Record<string, string | null>>({});
	const [prevUserId, setPrevUserId] = useState(userId);
	const requestIdRef = useRef(0);
	const sessionEpochRef = useRef(0);
	const blobUrlsRef = useRef<Map<string, string>>(new Map());
	const resolvedRef = useRef<Set<string>>(new Set());
	const inFlightRef = useRef<Set<string>>(new Set());

	if (prevUserId !== userId) {
		setPrevUserId(userId);
		setAvatar(null);
		setUserAvatars({});
	}

	useEffect(() => {
		let cancelled = false;
		const requestId = ++requestIdRef.current;

		if (!userId) return;

		fetchAvatar()
			.then((blob) => {
				if (cancelled || requestIdRef.current !== requestId) return;
				const nextUrl = blob ? URL.createObjectURL(blob) : null;
				setAvatar({ userId, url: nextUrl });
			})
			.catch(() => {
				if (cancelled || requestIdRef.current !== requestId) return;
				setAvatar(null);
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

	useEffect(() => {
		sessionEpochRef.current += 1;
		const urls = blobUrlsRef.current;
		const resolved = resolvedRef.current;
		const inFlight = inFlightRef.current;

		return () => {
			sessionEpochRef.current += 1;
			for (const url of urls.values()) {
				URL.revokeObjectURL(url);
			}
			urls.clear();
			resolved.clear();
			inFlight.clear();
		};
	}, [normalizedCurrentUserId]);

	const requestUserAvatar = useCallback(
		(targetUserId: string) => {
			if (!normalizedCurrentUserId) return;
			const id = targetUserId.trim().toLowerCase();
			if (!UUID_REGEX.test(id) || id === normalizedCurrentUserId) return;
			if (resolvedRef.current.has(id) || inFlightRef.current.has(id)) return;

			const epoch = sessionEpochRef.current;
			inFlightRef.current.add(id);

			fetchUserAvatar(id)
				.then((blob) => {
					if (sessionEpochRef.current !== epoch) return;
					const previous = blobUrlsRef.current.get(id);
					if (previous) {
						URL.revokeObjectURL(previous);
						blobUrlsRef.current.delete(id);
					}
					const nextUrl = blob ? URL.createObjectURL(blob) : null;
					if (nextUrl) {
						blobUrlsRef.current.set(id, nextUrl);
					}
					resolvedRef.current.add(id);
					setUserAvatars((prev) => ({ ...prev, [id]: nextUrl }));
				})
				.catch(() => {
					if (sessionEpochRef.current !== epoch) return;
					resolvedRef.current.add(id);
					setUserAvatars((prev) => ({ ...prev, [id]: null }));
				})
				.finally(() => {
					if (sessionEpochRef.current === epoch) {
						inFlightRef.current.delete(id);
					}
				});
		},
		[normalizedCurrentUserId],
	);

	const invalidateUserAvatar = useCallback((targetUserId: string) => {
		const id = targetUserId.trim().toLowerCase();
		resolvedRef.current.delete(id);
		inFlightRef.current.delete(id);
		const existing = blobUrlsRef.current.get(id);
		if (existing) {
			URL.revokeObjectURL(existing);
			blobUrlsRef.current.delete(id);
		}
		setUserAvatars((prev) => {
			if (!(id in prev)) return prev;
			const next = { ...prev };
			delete next[id];
			return next;
		});
	}, []);

	const refresh = useCallback(() => {
		setRefreshKey((key) => key + 1);
	}, []);

	const clear = useCallback(() => {
		requestIdRef.current += 1;
		setAvatar(null);
	}, []);

	const currentAvatar = userId && avatar?.userId === userId ? avatar.url : null;

	return (
		<AvatarContext.Provider
			value={{
				currentUserId: normalizedCurrentUserId,
				avatarUrl: currentAvatar,
				hasAvatar: currentAvatar !== null,
				userAvatars,
				refresh,
				clear,
				requestUserAvatar,
				invalidateUserAvatar,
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

export function useUserAvatar(userId?: string | null): string | null {
	const context = useContext(AvatarContext);
	const normalizedId = userId ? userId.trim().toLowerCase() : null;
	const requestUserAvatar = context?.requestUserAvatar;

	useEffect(() => {
		if (!normalizedId || !requestUserAvatar) return;
		requestUserAvatar(normalizedId);
	}, [normalizedId, requestUserAvatar]);

	if (!context || !normalizedId) return null;
	if (normalizedId === context.currentUserId) return context.avatarUrl;
	return context.userAvatars[normalizedId] ?? null;
}

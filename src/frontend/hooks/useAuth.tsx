"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { authFetch, clearToken, logout as revokeSession } from "@/utils/auth";
import { isStaffRole } from "@/utils/api";
import { useCurrentUser, type CurrentUser } from "@/utils/UserContext";

type AuthContextValue = {
	user: CurrentUser | null;
	loading: boolean;
	isStaff: boolean;
	isAdmin: boolean;
	setUser: (user: CurrentUser | null) => void;
	refreshUser: () => Promise<CurrentUser | null>;
	logout: () => Promise<void>;
};

export function useAuth(): AuthContextValue {
	const router = useRouter();
	const { user, loading, setUser } = useCurrentUser();

	const logout = useCallback(async () => {
		await revokeSession();
		setUser(null);
		router.replace("/login");
		router.refresh();
	}, [router, setUser]);

	const refreshUser = useCallback(async (): Promise<CurrentUser | null> => {
		try {
			const res = await authFetch("/api/auth/me");
			if (res.status === 404) {
				clearToken();
				setUser(null);
				router.replace("/login");
				return null;
			}
			if (!res.ok) return null;
			const profile = (await res.json()) as CurrentUser;
			setUser(profile);
			return profile;
		} catch {
			return null;
		}
	}, [router, setUser]);

	return {
		user,
		loading,
		isStaff: isStaffRole(user?.role),
		isAdmin: user?.role === "ROLE_ADMIN",
		setUser,
		refreshUser,
		logout,
	};
}

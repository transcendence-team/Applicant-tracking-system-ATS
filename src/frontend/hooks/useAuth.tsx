"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { logout as revokeSession } from "@/utils/auth";
import { isStaffRole } from "@/utils/api";
import { useCurrentUser, type CurrentUser } from "@/utils/UserContext";

type AuthContextValue = {
	user: CurrentUser | null;
	loading: boolean;
	isStaff: boolean;
	isAdmin: boolean;
	setUser: (user: CurrentUser | null) => void;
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

	return {
		user,
		loading,
		isStaff: isStaffRole(user?.role),
		isAdmin: user?.role === "ROLE_ADMIN",
		setUser,
		logout,
	};
}

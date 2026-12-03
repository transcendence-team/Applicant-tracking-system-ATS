"use client";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
	ApiError,
	apiFetch,
	clearToken,
	getToken,
	isStaffRole,
	type UserProfile,
} from "@/utils/api";

type AuthContextValue = {
	user: UserProfile | null;
	loading: boolean;
	isStaff: boolean;
	isAdmin: boolean;
	setUser: (user: UserProfile | null) => void;
	refreshUser: () => Promise<UserProfile | null>;
	logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
	const router = useRouter();
	const [user, setUser] = useState<UserProfile | null>(null);
	const [loading, setLoading] = useState(true);

	const logout = useCallback(() => {
		clearToken();
		setUser(null);
		router.replace("/login");
	}, [router]);

	const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
		const token = getToken();
		if (!token) {
			setUser(null);
			setLoading(false);
			router.replace("/login");
			return null;
		}

		try {
			const profile = await apiFetch<UserProfile>("/api/auth/me");
			setUser(profile);
			return profile;
		} catch (err) {
			if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
				clearToken();
				setUser(null);
				router.replace("/login");
			}
			return null;
		} finally {
			setLoading(false);
		}
	}, [router]);

	useEffect(() => {
		let cancelled = false;
		const token = getToken();

		if (!token) {
			router.replace("/login");
			return;
		}

		apiFetch<UserProfile>("/api/auth/me")
			.then((profile) => {
				if (!cancelled) setUser(profile);
			})
			.catch((err) => {
				if (
					!cancelled &&
					err instanceof ApiError &&
					(err.status === 401 || err.status === 404)
				) {
					clearToken();
					router.replace("/login");
				}
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [router]);

	return (
		<AuthContext.Provider
			value={{
				user,
				loading,
				isStaff: isStaffRole(user?.role),
				isAdmin: user?.role === "ROLE_ADMIN",
				setUser,
				refreshUser,
				logout,
			}}
		>
			{children}
		</AuthContext.Provider>
	);
}

export function useAuth(): AuthContextValue {
	const ctx = useContext(AuthContext);
	if (!ctx) {
		throw new Error("useAuth must be used inside AuthProvider");
	}
	return ctx;
}

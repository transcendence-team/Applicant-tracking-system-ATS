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
	const [authError, setAuthError] = useState("");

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
			setAuthError("");
			const profile = await apiFetch<UserProfile>("/api/auth/me");
			setUser(profile);
			return profile;
		} catch (err) {
			if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
				clearToken();
				setUser(null);
				router.replace("/login");
			} else {
				setAuthError(
					err instanceof ApiError
						? err.message
						: "Could not reach the authentication server."
				);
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
				if (!cancelled) {
					setUser(profile);
					setAuthError("");
				}
			})
			.catch((err) => {
				if (cancelled) return;
				if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
					clearToken();
					router.replace("/login");
				} else {
					setAuthError(
						err instanceof ApiError
							? err.message
							: "Could not reach the authentication server."
					);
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
			{!loading && !user && authError ? (
				<div className="min-h-dvh bg-[#1A1A1A] flex items-center justify-center p-4">
					<div className="w-full max-w-md rounded-[24px] bg-white p-6 sm:p-8 text-center space-y-4">
						<h1 className="text-xl font-bold text-[#1A1A1A]">Connection Error</h1>
						<p className="text-sm text-[#1A1A1A]/75">{authError}</p>
						<div className="flex flex-wrap justify-center gap-3 pt-2">
							<button
								type="button"
								onClick={() => {
									setLoading(true);
									void refreshUser();
								}}
								className="h-10 px-5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer"
							>
								Retry
							</button>
							<button
								type="button"
								onClick={logout}
								className="h-10 px-5 rounded-[12px] bg-[#EDEDED] text-[#1A1A1A] text-sm font-semibold hover:bg-[#DEDEDE] cursor-pointer"
							>
								Sign in again
							</button>
						</div>
					</div>
				</div>
			) : (
				children
			)}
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

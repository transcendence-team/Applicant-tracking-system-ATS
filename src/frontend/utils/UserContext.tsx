"use client"
import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authFetch, clearToken } from "@/utils/auth";
import type { UserRole } from "@/utils/roles";

export type CurrentUser = {
	id: string;
	email: string;
	role?: UserRole;
	active?: boolean;
	firstName?: string | null;
	lastName?: string | null;
	emailVerified?: boolean;
	phone?: string | null;
	location?: string | null;
	department?: string | null;
	jobTitle?: string | null;
	linkedinUrl?: string | null;
	githubUrl?: string | null;
	portfolioUrl?: string | null;
	bio?: string | null;
	lastLoginAt?: string | null;
	createdAt?: string;
	updatedAt?: string;
};

type UserContextValue = {
	user: CurrentUser | null;
	loading: boolean;
	setUser: (user: CurrentUser | null) => void;
};

const UserContext = createContext<UserContextValue>({
	user: null,
	loading: true,
	setUser: () => {},
});

export function UserProvider({
	children,
	initialUser = null,
}: {
	children: React.ReactNode;
	initialUser?: CurrentUser | null;
}) {
	const router = useRouter();
	const [user, setUser] = useState<CurrentUser | null>(initialUser);
	const [prevInitialUser, setPrevInitialUser] = useState(initialUser);
	const [loading, setLoading] = useState(initialUser === null);

	if (prevInitialUser !== initialUser) {
		setPrevInitialUser(initialUser);
		if (initialUser !== null) {
			setUser(initialUser);
			setLoading(false);
		}
	}

	useEffect(() => {
		if (initialUser !== null) {
			return;
		}

		let cancelled = false;

		authFetch("/api/auth/me")
			.then(async (res) => {
				if (res.status === 404) {
					clearToken();
					if (!cancelled) router.replace("/login");
					return;
				}
				if (!res.ok) return;
				const data: CurrentUser = await res.json();
				if (!cancelled) setUser(data);
			})
			.catch(() => {})
			.finally(() => { if (!cancelled) setLoading(false); });

		return () => { cancelled = true; };
	}, [initialUser, router]);

	return (
		<UserContext.Provider value={{ user, loading, setUser }}>
			{children}
		</UserContext.Provider>
	);
}

export function useCurrentUser() {
	return useContext(UserContext);
}

export function getInitials(user: CurrentUser | null): string {
	if (!user) return "";
	return (
		((user.firstName?.[0] ?? "") + (user.lastName?.[0] ?? "")).toUpperCase() ||
		(user.email[0]?.toUpperCase() ?? "")
	);
}
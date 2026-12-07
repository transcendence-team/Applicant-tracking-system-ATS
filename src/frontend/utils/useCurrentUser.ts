

"use client"
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authFetch, clearToken } from "@/utils/auth";

export type CurrentUser = {
	email: string;
	firstName?: string | null;
	lastName?: string | null;
};

export function useCurrentUser(): CurrentUser | null {
	const router = useRouter();
	const [user, setUser] = useState<CurrentUser | null>(null);

	// useEffect(() => {
	// 	let cancelled = false;

	// 	authFetch("/api/auth/me")
	// 		.then(async (res) => {
	// 			if (res.status === 404) {
	// 				clearToken();
	// 				if (!cancelled) router.replace("/login");
	// 				return;
	// 			}
	// 			if (!res.ok) return;
	// 			const data: CurrentUser = await res.json();
	// 			if (!cancelled) setUser(data);
	// 		})
	// 		.catch((e) => console.error(e));

	// 	return () => { cancelled = true; };
	// }, [router]);

	return user;
}
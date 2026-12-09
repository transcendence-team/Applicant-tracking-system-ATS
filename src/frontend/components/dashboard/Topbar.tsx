"use client"
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type CurrentUser = {
	email: string;
	firstName?: string | null;
	lastName?: string | null;
	emailVerified?: boolean;
};

function getToken(): string | null {
	const cookie = document.cookie
		.split(";")
		.map((c) => c.trim())
		.find((c) => c.startsWith("token="));
	return cookie ? decodeURIComponent(cookie.slice("token=".length)) : null;
}

export default function TopBar() {
	const router = useRouter();
	const [user, setUser] = useState<CurrentUser | null>(null);
	const [verifyStatus, setVerifyStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

	useEffect(() => {
		let cancelled = false;
		const token = getToken();

		if (!token) {
			router.replace("/login");
			return;
		}

		fetch("/api/auth/me", {
			headers: { Authorization: `Bearer ${token}` },
		})
			.then(async (res) => {
				if (res.status === 401 || res.status === 404) {
					document.cookie = "token=; path=/; max-age=0; SameSite=Lax; Secure";
					if (!cancelled) router.replace("/login");
					return;
				}
				if (!res.ok) return;
				const data: CurrentUser = await res.json();
				if (!cancelled) setUser(data);
			})
			.catch(() => {});

		return () => { cancelled = true; };
	}, [router]);

	async function handleSendVerification() {
		const token = getToken();
		if (!token || verifyStatus === "sending") return;
		setVerifyStatus("sending");

		try {
			const res = await fetch("/api/auth/send-verification", {
				method: "POST",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (res.status === 409) {
				setUser((prev) => (prev ? { ...prev, emailVerified: true } : prev));
				setVerifyStatus("idle");
				return;
			}
			setVerifyStatus(res.ok ? "sent" : "error");
		} catch {
			setVerifyStatus("error");
		}
	}

	const initials = user
		? ((user.firstName?.[0] ?? "") + (user.lastName?.[0] ?? "")).toUpperCase() ||
			(user.email[0]?.toUpperCase() ?? "")
		: "";

	return (
		<header className="h-[60px] pl-6 pr-12 flex items-center justify-between absolute inset-x-0 top-12 z-10 pointer-events-none">
			<p className="text-2xl text-white pointer-events-auto">LOGO</p>

			<div className="h-[60px] px-4 rounded-[10px] bg-[#EDEDED] flex items-center gap-3 pointer-events-auto">
				{user?.email && <span className="hidden md:block text-sm text-black">{user.email}</span>}
				{user && user.emailVerified === false && (
					verifyStatus === "sent" ? (
						<span className="text-xs font-medium text-green-700 bg-green-100 px-2.5 py-1 rounded-full">
							Verification sent
						</span>
					) : (
						<button
							type="button"
							onClick={handleSendVerification}
							disabled={verifyStatus === "sending"}
							className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#1A1A1A] text-white hover:bg-black cursor-pointer disabled:opacity-50"
						>
							{verifyStatus === "sending"
								? "Sending..."
								: verifyStatus === "error"
									? "Retry verify"
									: "Verify email"}
						</button>
					)
				)}
				<div className="w-10 h-10 rounded-full bg-[#1A1A1A] text-white text-sm flex items-center justify-center font-semibold">
					{initials}
				</div>
			</div>
		</header>
	);
}
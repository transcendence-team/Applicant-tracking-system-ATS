"use client"
import { useState } from "react";
import Image from "next/image";
import { authFetch } from "@/utils/auth";
import { useCurrentUser, getInitials } from "@/utils/UserContext";
import { useAvatar } from "@/hooks/useAvatar";

export default function TopBar() {
	const { user, setUser } = useCurrentUser();
	const [verifyStatus, setVerifyStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
	const initials = getInitials(user);
	const { avatarUrl } = useAvatar(Boolean(user));

	async function handleSendVerification() {
		if (!user || verifyStatus === "sending") return;
		setVerifyStatus("sending");

		try {
			const res = await authFetch("/api/auth/send-verification", {
				method: "POST",
			});
			if (res.status === 409) {
				setUser({ ...user, emailVerified: true });
				setVerifyStatus("idle");
				return;
			}
			setVerifyStatus(res.ok ? "sent" : "error");
		} catch {
			setVerifyStatus("error");
		}
	}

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
				<div className="w-10 h-10 rounded-full bg-[#1A1A1A] text-white text-sm flex items-center justify-center font-semibold overflow-hidden">
					{avatarUrl
						? <Image src={avatarUrl} alt="" width={40} height={40} unoptimized className="w-full h-full object-cover" />
						: initials}
				</div>
			</div>
		</header>
	);
}
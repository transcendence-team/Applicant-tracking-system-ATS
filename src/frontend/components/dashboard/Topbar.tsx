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
	const { avatarUrl } = useAvatar(user?.id);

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
		<header className="flex items-center justify-end min-w-0 py-3 pr-3 sm:pr-6 lg:absolute lg:right-12 lg:top-12 lg:z-10 lg:p-0">
			<div className="min-w-0 min-h-12 px-2 rounded-[10px] bg-[#EDEDED] flex items-center gap-2 sm:px-4 sm:gap-3 lg:min-h-[60px]">
				{user?.email && <span className="hidden sm:block max-w-60 truncate text-sm text-black" title={user.email}>{user.email}</span>}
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
				<div className="size-8 shrink-0 sm:size-10 rounded-full bg-[#1A1A1A] text-white text-sm flex items-center justify-center font-semibold overflow-hidden">
					{avatarUrl
						? <Image src={avatarUrl} alt="" width={40} height={40} unoptimized className="w-full h-full object-cover" />
						: initials}
				</div>
			</div>
		</header>
	);
}
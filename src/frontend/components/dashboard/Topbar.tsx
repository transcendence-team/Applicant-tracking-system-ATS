"use client";
import Link from "next/link";
import { formatRoleLabel, userDisplayName, userInitials } from "@/utils/api";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";

export default function TopBar() {
	const { user } = useAuth();
	const { connected } = useSocket();

	const initials = userInitials(user);
	const displayName = userDisplayName(user);

	return (
		<header className="h-20 px-6 flex items-center justify-between shrink-0">
			<Link href="/dashboard" className="flex items-center gap-3">
				<span className="text-2xl font-bold tracking-tight text-white">ATS</span>
				<span
					title={connected ? "Real-time updates connected" : "Reconnecting real-time updates"}
					className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] text-white/80"
				>
					<span
						className={`w-2 h-2 rounded-full ${
							connected ? "bg-emerald-400" : "bg-amber-400"
						}`}
					/>
					{connected ? "Live" : "Offline"}
				</span>
			</Link>

			<Link
				href="/dashboard/profile"
				className="h-13 px-4 rounded-[14px] bg-[#EDEDED] hover:bg-[#E2E2E2] transition-colors flex items-center gap-3"
			>
				{user && (
					<div className="hidden md:flex flex-col items-end leading-tight">
						<span className="text-sm font-semibold text-[#1A1A1A]">{displayName}</span>
						<span className="text-[11px] text-[#1A1A1A]/65">
							{formatRoleLabel(user.role)} · {user.email}
						</span>
					</div>
				)}
				<div className="w-9 h-9 rounded-full bg-[#1A1A1A] text-white text-xs flex items-center justify-center font-semibold">
					{initials}
				</div>
			</Link>
		</header>
	);
}

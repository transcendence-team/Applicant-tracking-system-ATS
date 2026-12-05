"use client";
import Link from "next/link";
import { formatRoleLabel, userDisplayName, userInitials } from "@/utils/api";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";

type TopBarProps = {
	mobileMenuOpen?: boolean;
	onToggleMobileMenu?: () => void;
};

export default function TopBar({ mobileMenuOpen, onToggleMobileMenu }: TopBarProps) {
	const { user } = useAuth();
	const { connected } = useSocket();

	const initials = userInitials(user);
	const displayName = userDisplayName(user);

	return (
		<header className="h-16 md:h-20 px-4 md:px-6 flex items-center justify-between gap-3 shrink-0">
			<div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
				{onToggleMobileMenu && (
					<button
						type="button"
						onClick={onToggleMobileMenu}
						aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
						aria-expanded={mobileMenuOpen}
						className="md:hidden w-10 h-10 rounded-[12px] bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
					>
						<svg
							className="w-5 h-5"
							fill="none"
							stroke="currentColor"
							strokeWidth={2}
							viewBox="0 0 24 24"
							aria-hidden="true"
						>
							{mobileMenuOpen ? (
								<path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
							) : (
								<path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
							)}
						</svg>
					</button>
				)}
				<Link href="/dashboard" className="flex items-center gap-2.5 sm:gap-3 min-w-0">
					<span className="text-xl md:text-2xl font-bold tracking-tight text-white">ATS</span>
					<span
						title={connected ? "Real-time updates connected" : "Reconnecting real-time updates"}
						className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] text-white/80 shrink-0"
					>
						<span
							className={`w-2 h-2 rounded-full ${
								connected ? "bg-emerald-400" : "bg-amber-400"
							}`}
						/>
						<span className="hidden xs:inline sm:inline">{connected ? "Live" : "Offline"}</span>
					</span>
				</Link>
			</div>

			<Link
				href="/dashboard/profile"
				className="h-11 md:h-13 px-2.5 md:px-4 rounded-[14px] bg-[#EDEDED] hover:bg-[#E2E2E2] transition-colors flex items-center gap-3 shrink-0 max-w-[60vw] sm:max-w-none"
			>
				{user && (
					<div className="hidden md:flex flex-col items-end leading-tight min-w-0">
						<span className="text-sm font-semibold text-[#1A1A1A] truncate max-w-[200px]">
							{displayName}
						</span>
						<span className="text-[11px] text-[#1A1A1A]/65 truncate max-w-[220px]">
							{formatRoleLabel(user.role)} · {user.email}
						</span>
					</div>
				)}
				<div className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-[#1A1A1A] text-white text-xs flex items-center justify-center font-semibold shrink-0">
					{initials}
				</div>
			</Link>
		</header>
	);
}

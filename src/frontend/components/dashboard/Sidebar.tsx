"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";

type NavItem = {
	label: string;
	href: string;
	badge?: number;
};

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
	const path = usePathname();
	const { user, isStaff, isAdmin, logout } = useAuth();
	const { unreadCount } = useSocket();

	const applicantMenu: NavItem[] = [
		{ label: "Browse jobs", href: "/dashboard" },
		{ label: "My applications", href: "/dashboard/myapplications" },
		{ label: "Profile", href: "/dashboard/profile" },
		{ label: "Notifications", href: "/dashboard/notifications", badge: unreadCount },
	];

	const staffMenu: NavItem[] = [
		{ label: "Overview & jobs", href: "/dashboard/jobs" },
		{ label: "Kanban pipeline", href: "/dashboard/applications" },
		{ label: "Browse board", href: "/dashboard" },
		...(isAdmin ? [{ label: "User management", href: "/dashboard/users" }] : []),
		{ label: "Profile", href: "/dashboard/profile" },
		{ label: "Notifications", href: "/dashboard/notifications", badge: unreadCount },
	];

	const menu = user && isStaff ? staffMenu : applicantMenu;
	const isSettings = path.startsWith("/dashboard/settings");

	return (
		<aside className="w-full md:w-56 shrink-0 text-white px-6 pb-6 pt-4 flex flex-col flex-1 overflow-y-auto">
			<nav className="flex flex-col gap-3.5 mt-2 md:mt-4">
				{menu.map((item) => {
					const isActive =
						item.href === "/dashboard"
							? path === "/dashboard"
							: path === item.href || path.startsWith(`${item.href}/`);
					return (
						<Link
							key={item.href}
							href={item.href}
							onClick={onNavigate}
							className={`flex items-center justify-between gap-2 text-sm font-medium transition-colors py-1 ${
								isActive ? "text-white" : "text-white/40 hover:text-white/75"
							}`}
						>
							<span>{item.label}</span>
							{(item.badge ?? 0) > 0 && (
								<span className="min-w-5 h-5 px-1.5 rounded-full bg-white text-[#1A1A1A] text-xs font-bold flex items-center justify-center">
									{item.badge! > 99 ? "99+" : item.badge}
								</span>
							)}
						</Link>
					);
				})}
			</nav>
			<div className="mt-auto flex flex-col gap-3.5 pt-4 border-t border-white/10">
				<Link
					className={`text-sm font-medium transition-colors py-1 ${
						isSettings ? "text-white" : "text-white/40 hover:text-white/75"
					}`}
					href="/dashboard/settings"
					onClick={onNavigate}
				>
					Settings
				</Link>
				<button
					type="button"
					className="text-sm font-medium text-white/75 hover:text-white text-left cursor-pointer py-1"
					onClick={() => {
						onNavigate?.();
						logout();
					}}
				>
					Logout
				</button>
			</div>
		</aside>
	);
}

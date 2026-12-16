"use client"
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSocket } from "@/hooks/useSocket";
import { logout } from "@/utils/auth";
import type { UserRole } from "@/utils/roles";
import { useCurrentUser } from "@/utils/UserContext";
import LegalLinks from "../legal/LegalLinks";

type MenuItem = {
	label: string;
	href: string;
	count?: number;
};

const applicantMenu: MenuItem[] = [
	{ label: "Browse jobs", href: "/dashboard" },
	{ label: "My applications", href: "/dashboard/myapplications" },
	{ label: "Notifications", href: "/dashboard/notifications" },
	{ label: "Profile", href: "/dashboard/profile" },
];

const hrViewMenu: MenuItem[] = [
	{ label: "Job postings", href: "/dashboard/jobs" },
	{ label: "Applications", href: "/dashboard/applications" },
	{ label: "Candidates", href: "/dashboard/candidates" },
];

const hrMenu: MenuItem[] = [
	{ label: "Dashboard", href: "/dashboard" },
	{ label: "Applications", href: "/dashboard/applications" },
	{ label: "Candidates", href: "/dashboard/candidates" },
	{ label: "Notifications", href: "/dashboard/notifications" },
	{ label: "Profile", href: "/dashboard/profile" },
];

const adminMenu: MenuItem[] = [
	{ label: "Dashboard", href: "/dashboard" },
	{ label: "Users", href: "/dashboard/users" },
	{ label: "Audit logs", href: "/dashboard/audit" },
	{ label: "Notifications", href: "/dashboard/notifications" },
	{ label: "Profile", href: "/dashboard/profile" },
];

export default function Sidebar({ initialRole }: { initialRole?: UserRole }) {
	const router = useRouter();
	const path = usePathname();
	const { user } = useCurrentUser();
	const { unreadCount } = useSocket();
	const role = user?.role ?? initialRole ?? "ROLE_APPLICANT";

	async function HandleLogout() {
		await logout();
		router.push("/login");
		router.refresh();
	}

	const primaryMenu =
		role === "ROLE_ADMIN"
			? adminMenu
			: role === "ROLE_HR"
				? hrMenu
				: applicantMenu;
	const showHrViewSection = role === "ROLE_ADMIN";
	const isSettings = path.startsWith("/dashboard/settings");

	function renderMenuItem(item: MenuItem) {
		const isActive =
			item.href === "/dashboard"
				? path === "/dashboard"
				: path === item.href || path.startsWith(`${item.href}/`);

		return (
			<Link
				className={`flex items-center gap-2 ${isActive ? "text-white" : "text-white/30"}`}
				key={item.href}
				href={item.href}
			>
				{item.label}
				{(item.count ?? 0) > 0 && (
					<span className="min-w-5 h-5 px-1 rounded-full bg-background text-foreground text-xs font-bold flex items-center justify-center">
						{item.count! > 9 ? "+9" : item.count}
					</span>
				)}
			</Link>
		);
	}

	return (
		<aside className="w-48 text-white p-6 flex flex-col">
			<nav className="flex flex-col gap-4 w-fit mt-30">
				{primaryMenu.map((item) =>
					item.href === "/dashboard/notifications"
						? renderMenuItem({ ...item, count: unreadCount })
						: renderMenuItem(item)
				)}

				{showHrViewSection && (
					<>
						<div className="pt-3 mt-1 border-t border-white/15">
							<span className="text-[11px] uppercase tracking-wider text-white/40">
								HR View
							</span>
						</div>
						{hrViewMenu.map(renderMenuItem)}
					</>
				)}
			</nav>
			<div className="mt-auto flex flex-col gap-4 pt-4">
				<Link
					className={`${isSettings ? "text-white" : "text-white/30"}`}
					href="/dashboard/settings"
				>
					Settings
				</Link>
				<button className="text-white text-left cursor-pointer" onClick={HandleLogout}>
					Logout
				</button>
				<LegalLinks/>
			</div>
		</aside>
	);
}

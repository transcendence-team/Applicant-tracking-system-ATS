"use client"
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CountBadge } from "@/components/ui/Badge";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import type { UserRole } from "@/utils/roles";
import LegalLinks from "../legal/LegalLinks";

type MenuItem = {
	label: string;
	href: string;
};

const menuItem = "relative flex min-h-11 items-center gap-2 transition-colors";
const inactiveItem = "text-white/30 hover:text-white/80 focus-visible:text-white";

const applicantMenu: MenuItem[] = [
	{ label: "Browse jobs", href: "/dashboard" },
	{ label: "My applications", href: "/dashboard/myapplications" },
	{ label: "Notifications", href: "/dashboard/notifications" },
	{ label: "Profile", href: "/dashboard/profile" },
];

const sharedStaffMenu: MenuItem[] = [
	{ label: "Applications", href: "/dashboard/applications" },
	{ label: "Notifications", href: "/dashboard/notifications" },
];

const hrViewMenu: MenuItem[] = [
	{ label: "Job postings", href: "/dashboard/jobs" },
	...sharedStaffMenu,
];

const hrMenu: MenuItem[] = [
	{ label: "Job postings", href: "/dashboard" },
	...sharedStaffMenu,
	{ label: "Profile", href: "/dashboard/profile" },
];

const adminMenu: MenuItem[] = [
	{ label: "Dashboard", href: "/dashboard" },
	{ label: "Users", href: "/dashboard/users" },
	{ label: "Audit logs", href: "/dashboard/audit" },
	{ label: "Profile", href: "/dashboard/profile" },
];

export default function Sidebar({ initialRole }: { initialRole?: UserRole }) {
	const path = usePathname();
	const { user, logout } = useAuth();
	const [logoutState, setLogoutState] = useState<"closed" | "confirm" | "busy">("closed");
	const { unreadCount } = useSocket();
	const role = user?.role ?? initialRole ?? "ROLE_APPLICANT";
	const drawer = useRef<HTMLDialogElement>(null);

	function closeDrawer() {
		drawer.current?.close();
	}

	useEffect(() => {
		const desktop = window.matchMedia("(min-width: 64rem)");
		desktop.addEventListener("change", closeDrawer);
		return () => desktop.removeEventListener("change", closeDrawer);
	}, []);

	useEffect(closeDrawer, [path]);

	async function handleLogout() {
		setLogoutState("busy");
		try {
			await logout();
		} finally {
			setLogoutState("closed");
		}
	}

	const primaryMenu =
		role === "ROLE_ADMIN"
			? adminMenu
			: role === "ROLE_HR"
				? hrMenu
				: applicantMenu;
	const showHrViewSection = role === "ROLE_ADMIN";

	function renderMenuItem(item: MenuItem) {
		const isActive =
			item.href === "/dashboard"
				? path === "/dashboard" || (role === "ROLE_HR" && path === "/dashboard/jobs")
				: path === item.href || path.startsWith(`${item.href}/`);
		const count = item.href === "/dashboard/notifications" ? unreadCount : 0;

		return (
			<Link
				className={`${menuItem} ${isActive ? "text-white" : inactiveItem}`}
				key={item.href}
				href={item.href}
				aria-current={isActive ? "page" : undefined}
				onNavigate={closeDrawer}
			>
				{isActive && (
					<span aria-hidden="true" className="absolute -left-6 h-7 w-1.5 rounded-r-full bg-white" />
				)}
				{item.label}
				{count > 0 && <CountBadge count={count} max={9} />}
			</Link>
		);
	}

	const menu = (
		<>
			<nav aria-label="Dashboard" className="flex flex-col gap-1">
				{primaryMenu.map(renderMenuItem)}

				{showHrViewSection && (
					<>
						<div className="pt-3 mt-1 border-t border-white/15">
							<span className="text-[11px] uppercase tracking-wider text-white/65">
								HR View
							</span>
						</div>
						{hrViewMenu.map(renderMenuItem)}
					</>
				)}
			</nav>
			<div className="mt-auto flex flex-col gap-1 pt-4">
				{renderMenuItem({ label: "Settings", href: "/dashboard/settings" })}
				<button
					type="button"
					aria-haspopup="dialog"
					className={`${menuItem} text-white cursor-pointer`}
					onClick={() => {
						closeDrawer();
						setLogoutState("confirm");
					}}
				>
					Logout
				</button>
				<LegalLinks className="text-white/65 [&_a:hover]:text-white max-lg:[&_a]:py-3" />
			</div>
		</>
	);

	return (
		<>
			<aside className="hidden w-48 shrink-0 flex-col text-white bg-primary-dark lg:flex">
				<p className="mt-12 mb-9 flex h-[60px] shrink-0 items-center pl-6 text-2xl font-bold tracking-wide">ATS</p>
				<div className="flex flex-1 flex-col overflow-y-auto px-6 pb-6">
					{menu}
				</div>
			</aside>
			<div className="flex items-center gap-1 px-2 text-white sm:gap-3 sm:px-4 lg:hidden">
				<button
					type="button"
					aria-label="Open navigation"
					aria-haspopup="dialog"
					className="relative grid size-11 place-items-center rounded-lg hover:bg-primary-light hover:text-primary"
					onClick={() => drawer.current?.showModal()}
				>
					<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
						<path d="M3 5h18M3 12h18M3 19h18" />
					</svg>
					{unreadCount > 0 && <span className="absolute right-1 top-1 size-2 rounded-full bg-primary" />}
				</button>
				<span className="text-lg font-bold tracking-wide sm:text-2xl">ATS</span>
			</div>
			<dialog
				ref={drawer}
				aria-label="Dashboard navigation"
				className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-primary-dark text-white backdrop:bg-primary-dark/50"
				onClick={(event) => {
					if (event.target === event.currentTarget) closeDrawer();
				}}
			>
				<div className="flex min-h-full flex-col px-6 py-4">
					<div className="mb-4 flex items-center justify-between">
						<span className="text-xl">Menu</span>
						<button
							type="button"
							aria-label="Close navigation"
							className="grid size-11 place-items-center rounded-lg hover:bg-primary-light hover:text-primary"
							onClick={closeDrawer}
						>
							<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
								<path d="m6 6 12 12M18 6 6 18" />
							</svg>
						</button>
					</div>
					{menu}
				</div>
			</dialog>
			{logoutState !== "closed" && (
				<ConfirmDialog
					title="Log out?"
					description="Are you sure you want to log out of your account?"
					confirmLabel="Log out"
					busyLabel="Logging out..."
					busy={logoutState === "busy"}
					onConfirm={handleLogout}
					onClose={() => setLogoutState("closed")}
				/>
			)}
		</>
	);
}

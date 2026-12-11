"use client"
import { useCurrentUser, getInitials } from "@/utils/UserContext";

export default function TopBar() {
	const {user} = useCurrentUser();
	const initials = getInitials(user);

	return (
		<header className="h-[60px] pl-6 pr-12 flex items-center justify-between absolute inset-x-0 top-12 z-10 pointer-events-none">
			<p className="text-2xl text-white pointer-events-auto">LOGO</p>

			<div className="h-[60px] px-4 rounded-[10px] bg-[#EDEDED] flex items-center gap-3 pointer-events-auto">
				{user?.email && <span className="hidden md:block text-sm text-black">{user.email}</span>}
				<div className="w-10 h-10 rounded-full bg-[#1A1A1A] text-white text-sm flex items-center justify-center font-semibold">
					{initials}
				</div>
			</div>
		</header>
	);
}
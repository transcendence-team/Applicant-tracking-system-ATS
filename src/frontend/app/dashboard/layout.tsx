import { redirect } from "next/navigation";
import Sidebar from "@/components/dashboard/Sidebar";
import Topbar from "@/components/dashboard/Topbar";
import { UserProvider } from "@/utils/UserContext";
import { getServerCurrentUser, getServerSession } from "@/utils/serverFetch";
import { AvatarProvider } from "@/hooks/useAvatar";
import { SocketProvider } from "@/hooks/useSocket";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
	const [session, user] = await Promise.all([
		getServerSession(),
		getServerCurrentUser(),
	]);

	if (user) {
		if (user.active === false) {
			redirect("/session/clear");
		}
		if (user.role && user.role !== session.role) {
			redirect("/session/refresh");
		}
	}

	return (
		<UserProvider initialUser={user}>
			<SocketProvider>
				<AvatarProvider>
					<div className="relative flex h-screen bg-[#1A1A1A]">
						<Topbar />
						<Sidebar initialRole={session.role} />
						<div className="flex-1 min-w-0 min-h-0 pt-6 pr-6">
							<div className="h-full flex flex-col bg-white rounded-t-[30px] overflow-hidden relative">
								<main className="flex-1 overflow-y-auto p-6">{children}</main>
							</div>
						</div>
					</div>
				</AvatarProvider>
			</SocketProvider>
		</UserProvider>
	);
}

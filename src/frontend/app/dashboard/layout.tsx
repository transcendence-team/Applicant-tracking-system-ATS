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
					<div className="relative grid h-dvh grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-primary-dark lg:flex">
						<Sidebar initialRole={session.role} />
						<Topbar />
						<div className="col-span-2 flex-1 min-w-0 min-h-0 lg:pt-6 lg:pr-6">
							<div className="h-full flex flex-col bg-background rounded-t-3xl lg:rounded-t-[30px] overflow-hidden relative">
								<main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
							</div>
						</div>
					</div>
				</AvatarProvider>
			</SocketProvider>
		</UserProvider>
	);
}

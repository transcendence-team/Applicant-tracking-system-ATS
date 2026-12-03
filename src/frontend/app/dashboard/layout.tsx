import Sidebar from "@/components/dashboard/Sidebar";
import TopBar from "@/components/dashboard/Topbar";
import { AuthProvider } from "@/hooks/useAuth";
import { SocketProvider } from "@/hooks/useSocket";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
	return (
		<AuthProvider>
			<SocketProvider>
				<div className="flex flex-col h-screen bg-[#1A1A1A]">
					<TopBar />
					<div className="flex flex-1 min-h-0">
						<Sidebar />
						<div className="flex-1 min-w-0 min-h-0 pr-6">
							<div className="h-full flex flex-col bg-white rounded-t-[30px] overflow-hidden relative">
								<main className="flex-1 overflow-y-auto p-6">{children}</main>
							</div>
						</div>
					</div>
				</div>
			</SocketProvider>
		</AuthProvider>
	);
}

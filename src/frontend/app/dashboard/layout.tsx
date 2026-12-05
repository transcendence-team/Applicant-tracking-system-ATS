"use client";
import { useEffect, useState } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import TopBar from "@/components/dashboard/Topbar";
import { AuthProvider } from "@/hooks/useAuth";
import { SocketProvider } from "@/hooks/useSocket";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

	useEffect(() => {
		if (!mobileMenuOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setMobileMenuOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [mobileMenuOpen]);

	return (
		<AuthProvider>
			<SocketProvider>
				<div className="flex flex-col h-dvh bg-[#1A1A1A] overflow-hidden">
					<TopBar
						mobileMenuOpen={mobileMenuOpen}
						onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
					/>
					<div className="flex flex-1 min-h-0 relative">
						{/* Desktop Sidebar */}
						<div className="hidden md:flex shrink-0">
							<Sidebar />
						</div>

						{/* Mobile Drawer Sidebar */}
						{mobileMenuOpen && (
							<div
								className="fixed inset-0 z-40 md:hidden flex"
								role="dialog"
								aria-modal="true"
								aria-label="Navigation menu"
							>
								<div
									className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
									onClick={() => setMobileMenuOpen(false)}
								/>
								<div className="relative z-10 w-64 max-w-[80vw] h-full bg-[#1A1A1A] flex flex-col pt-4 shadow-2xl">
									<div className="flex items-center justify-between px-6 pb-3 border-b border-white/10">
										<span className="text-xl font-bold tracking-tight text-white">ATS</span>
										<button
											type="button"
											onClick={() => setMobileMenuOpen(false)}
											aria-label="Close navigation menu"
											className="w-8 h-8 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center text-sm cursor-pointer"
										>
											✕
										</button>
									</div>
									<Sidebar onNavigate={() => setMobileMenuOpen(false)} />
								</div>
							</div>
						)}

						<div className="flex-1 min-w-0 min-h-0 px-0 md:pr-6">
							<div className="h-full flex flex-col bg-white rounded-t-[20px] md:rounded-t-[30px] overflow-hidden relative">
								<main className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6">{children}</main>
							</div>
						</div>
					</div>
				</div>
			</SocketProvider>
		</AuthProvider>
	);
}

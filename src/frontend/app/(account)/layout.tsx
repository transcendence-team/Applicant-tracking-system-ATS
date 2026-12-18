"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import "./account-panel.css";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
	const isRegister = usePathname() === "/register";

	return (
		<div className={`relative flex min-h-screen ${isRegister ? "justify-start" : "justify-end"}`}>
			<aside
				aria-label="Platform overview"
				data-register={isRegister}
				className="account-panel absolute inset-y-5 left-5 z-10 hidden w-[calc(50%-1.25rem)] flex-col items-center justify-center overflow-hidden rounded-[30px] bg-primary-dark text-white lg:flex"
			>
				<div className="account-scene" aria-hidden="true" />
				<div className="account-caption">
					<p aria-hidden={isRegister}>
						Stay connected to your opportunities and pick up where you left off.
					</p>
					<p aria-hidden={!isRegister}>
						Discover jobs, showcase your skills, and track every step of your application.
					</p>
				</div>
			</aside>

			<div className="flex w-full items-center justify-center px-6 lg:w-1/2">
				<Suspense>{children}</Suspense>
			</div>
		</div>
	);
}

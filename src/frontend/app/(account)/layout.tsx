"use client";
import { Suspense } from "react";
import { usePathname } from "next/navigation";

const roles = [
	{
		index: "01",
		title: "Candidates",
		description:
			"Submit a PDF resume once, follow every stage from Received to Decision, and control your data.",
	},
	{
		index: "02",
		title: "HR Teams",
		description:
			"Advance applicants on a shared Kanban board, screen resumes with AI assistance, and draft postings faster.",
	},
] as const;

const stages = ["Received", "Reviewed", "Interview", "Decision"] as const;

export default function AccountLayout({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	const isRegister = pathname === "/register";
	const contextLabel = isRegister
		? "Create Account"
		: pathname === "/forgot-password" || pathname === "/reset-password"
			? "Account Recovery"
			: "Sign In";

	return (
		<div
			className={`relative flex min-h-screen bg-background ${
				isRegister ? "justify-start" : "justify-end"
			}`}
		>
			<aside
				aria-label="Platform overview"
				className={`absolute top-5 bottom-5 left-5 z-10 hidden w-[calc(50%-1.25rem)] flex-col justify-between rounded-[24px] bg-primary-dark p-10 text-white transition-transform duration-300 ease-out motion-reduce:transition-none lg:flex xl:p-12 ${
					isRegister ? "translate-x-full" : ""
				}`}
			>
				<header className="flex items-baseline justify-between border-b border-white/15 pb-5">
					<span className="text-lg font-bold tracking-[0.16em]">ATS</span>
					<span className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/65">
						{contextLabel}
					</span>
				</header>

				<div className="my-auto py-8">
					<h2 className="max-w-[16ch] text-3xl leading-[1.1] font-semibold tracking-[-0.025em] xl:text-[2.625rem]">
						{isRegister
							? "One workspace for applying and hiring."
							: "Move every hire without friction."}
					</h2>
					<p className="mt-4 max-w-[44ch] text-sm leading-relaxed text-white/80">
						Candidates see real application progress as it happens. Hiring teams review resumes and manage decisions from one pipeline.
					</p>

					<dl className="mt-10 divide-y divide-white/15 border-y border-white/15">
						{roles.map((role) => (
							<div
								key={role.index}
								className="grid grid-cols-[2.5rem_1fr] gap-x-4 py-5"
							>
								<dt className="pt-0.5 text-xs font-semibold tabular-nums tracking-[0.12em] text-white/65">
									{role.index}
								</dt>
								<dd>
									<p className="text-sm font-semibold tracking-tight text-white">
										{role.title}
									</p>
									<p className="mt-1 text-xs leading-relaxed text-white/75">
										{role.description}
									</p>
								</dd>
							</div>
						))}
					</dl>
				</div>

				<footer className="border-t border-white/15 pt-5">
					<ol
						aria-label="Hiring stages"
						className="flex flex-wrap items-center justify-between gap-y-2 text-[11px] font-medium uppercase tracking-[0.14em] text-white/70"
					>
						{stages.map((stage, index) => (
							<li key={stage} className="flex items-center gap-2">
								<span className="tabular-nums text-white/45">0{index + 1}</span>
								<span>{stage}</span>
							</li>
						))}
					</ol>
				</footer>
			</aside>

			<div className="flex w-full items-center justify-center px-6 lg:w-1/2">
				<Suspense>{children}</Suspense>
			</div>
		</div>
	);
}

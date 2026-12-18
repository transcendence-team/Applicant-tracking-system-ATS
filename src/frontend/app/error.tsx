"use client";

import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Button, { buttonStyles } from "@/components/ui/Button";

export default function GlobalError({
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<main className="flex min-h-dvh items-center justify-center bg-primary-light p-4 sm:p-6">
			<section
				role="alert"
				className="w-full max-w-md space-y-4 rounded-[28px] border border-primary/15 bg-white p-8 text-center shadow-sm"
			>
				<div className="flex justify-center">
					<Badge tone="danger">Unexpected error</Badge>
				</div>
				<h1 className="text-2xl font-bold text-primary-dark">Something went wrong</h1>
				<p className="text-sm text-primary-dark/70">
					An unexpected error occurred while loading this page. You can try again or return to the dashboard.
				</p>
				<div className="flex flex-wrap items-center justify-center gap-3 pt-2">
					<Button type="button" size="sm" onClick={reset}>
						Try again
					</Button>
					<Link href="/dashboard" className={buttonStyles("secondary", "sm")}>
						Back to Dashboard
					</Link>
				</div>
			</section>
		</main>
	);
}

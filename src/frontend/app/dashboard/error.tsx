"use client";

import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Button, { buttonStyles } from "@/components/ui/Button";

export default function DashboardError({
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<div className="flex h-full min-h-[320px] items-center justify-center p-4">
			<section
				role="alert"
				className="w-full max-w-md space-y-4 rounded-[24px] border border-primary/15 bg-white p-6 text-center sm:p-8"
			>
				<div className="flex justify-center">
					<Badge tone="danger">View error</Badge>
				</div>
				<h2 className="text-xl font-bold text-primary-dark">Could not load this view</h2>
				<p className="text-sm text-primary-dark/70">
					Something went wrong while rendering this dashboard section. Please try again.
				</p>
				<div className="flex flex-wrap items-center justify-center gap-3 pt-1">
					<Button type="button" size="sm" onClick={reset}>
						Try again
					</Button>
					<Link href="/dashboard" className={buttonStyles("secondary", "sm")}>
						Back to Overview
					</Link>
				</div>
			</section>
		</div>
	);
}

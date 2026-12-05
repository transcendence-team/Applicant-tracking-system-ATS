"use client";
import Link from "next/link";

export default function DashboardError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<div className="h-full flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-[24px] bg-[#F7F7F7] border border-[#EAEAEA] p-6 sm:p-8 text-center space-y-4">
				<h2 className="text-xl font-bold text-[#1A1A1A]">Could not load this view</h2>
				<p className="text-sm text-[#1A1A1A]/70">
					{error.message || "Something went wrong while rendering this page."}
				</p>
				<div className="flex flex-wrap justify-center gap-3 pt-1">
					<button
						type="button"
						onClick={reset}
						className="h-10 px-5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer"
					>
						Retry
					</button>
					<Link
						href="/dashboard"
						className="inline-flex items-center justify-center h-10 px-5 rounded-[12px] bg-white border border-[#DEDEDE] text-[#1A1A1A] text-sm font-semibold hover:bg-[#EDEDED]"
					>
						Overview
					</Link>
				</div>
			</div>
		</div>
	);
}

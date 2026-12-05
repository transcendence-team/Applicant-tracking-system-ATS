"use client";
import Link from "next/link";

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<div className="min-h-dvh bg-[#F7F7F7] flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-[28px] bg-white p-8 text-center border border-[#EAEAEA] space-y-4">
				<h1 className="text-2xl font-bold text-[#1A1A1A]">Something went wrong</h1>
				<p className="text-sm text-[#1A1A1A]/70">
					{error.message || "An unexpected error occurred. Please try again."}
				</p>
				<div className="flex flex-wrap justify-center gap-3 pt-2">
					<button
						type="button"
						onClick={reset}
						className="h-10 px-5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer"
					>
						Try again
					</button>
					<Link
						href="/dashboard"
						className="inline-flex items-center justify-center h-10 px-5 rounded-[12px] bg-[#EDEDED] text-[#1A1A1A] text-sm font-semibold hover:bg-[#DEDEDE]"
					>
						Back to Dashboard
					</Link>
				</div>
			</div>
		</div>
	);
}

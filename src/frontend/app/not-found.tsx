import Link from "next/link";

export default function NotFound() {
	return (
		<div className="min-h-dvh bg-[#F7F7F7] flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-[28px] bg-white p-8 text-center border border-[#EAEAEA] space-y-4">
				<p className="text-xs font-semibold uppercase tracking-widest text-[#1A1A1A]/50">
					404
				</p>
				<h1 className="text-3xl font-bold text-[#1A1A1A]">Page not found</h1>
				<p className="text-sm text-[#1A1A1A]/70">
					The page you are looking for doesn&apos;t exist or has been moved.
				</p>
				<div className="pt-2">
					<Link
						href="/dashboard"
						className="inline-flex items-center justify-center h-11 px-6 rounded-[14px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black"
					>
						Go to Dashboard
					</Link>
				</div>
			</div>
		</div>
	);
}

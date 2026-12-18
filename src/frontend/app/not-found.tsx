import Link from "next/link";
import Badge from "@/components/ui/Badge";
import { buttonStyles } from "@/components/ui/Button";

export default function NotFound() {
	return (
		<main className="flex min-h-dvh items-center justify-center bg-primary-light p-4 sm:p-6">
			<section className="w-full max-w-md space-y-4 rounded-[28px] border border-primary/15 bg-white p-8 text-center shadow-sm">
				<div className="flex justify-center">
					<Badge tone="primary">Error 404</Badge>
				</div>
				<h1 className="text-3xl font-bold text-primary-dark">Page not found</h1>
				<p className="text-sm text-primary-dark/70">
					The page you are looking for doesn&apos;t exist or may have been moved.
				</p>
				<div className="flex flex-wrap items-center justify-center gap-3 pt-2">
					<Link href="/dashboard" className={buttonStyles("primary", "sm")}>
						Go to Dashboard
					</Link>
					<Link href="/login" className={buttonStyles("secondary", "sm")}>
						Sign in
					</Link>
				</div>
			</section>
		</main>
	);
}

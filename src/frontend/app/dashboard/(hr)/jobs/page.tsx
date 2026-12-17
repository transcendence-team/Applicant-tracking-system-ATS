import type { Metadata } from "next";
import { Suspense } from "react";
import ManageJobsPage from "@/components/dashboard/hr/JobPostingsManager";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Job Postings",
};

export default async function JobsPage() {
	await requireServerRole(["ROLE_HR", "ROLE_ADMIN"]);

	return (
		<Suspense fallback={<p className="text-primary-dark/70">Loading job postings...</p>}>
			<ManageJobsPage />
		</Suspense>
	);
}

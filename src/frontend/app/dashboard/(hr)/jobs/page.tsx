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
		<Suspense fallback={<p className="text-[#1A1A1A]/70">Loading job postings...</p>}>
			<ManageJobsPage />
		</Suspense>
	);
}

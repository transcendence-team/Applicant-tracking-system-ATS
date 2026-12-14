import type { Metadata } from "next";
import ManageJobsPage from "@/components/dashboard/hr/JobPostingsManager";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Job Postings",
};

export default async function JobsPage() {
	await requireServerRole(["ROLE_HR", "ROLE_ADMIN"]);

	return <ManageJobsPage />;
}

import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Job Postings",
};

export default async function JobPostingsPage() {
	await requireServerRole(["ROLE_HR", "ROLE_ADMIN"]);

	return <PageHeader title="Job postings" />;
}

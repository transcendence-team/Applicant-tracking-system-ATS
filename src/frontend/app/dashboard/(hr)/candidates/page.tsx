import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Candidates",
};

export default async function CandidatesPage() {
	await requireServerRole(["ROLE_HR", "ROLE_ADMIN"]);

	return <PageHeader title="Candidates" />;
}

import type { Metadata } from "next";
import KanbanPipeline from "@/components/dashboard/hr/KanbanPipeline";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Kanban Pipeline",
};

export default async function ApplicationsPage() {
	await requireServerRole(["ROLE_HR", "ROLE_ADMIN"]);

	return <KanbanPipeline />;
}

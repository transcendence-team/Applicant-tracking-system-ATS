import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Audit Logs",
};

export default async function AuditLogsPage() {
	await requireServerRole(["ROLE_ADMIN"]);

	return <PageHeader title="Audit logs" />;
}

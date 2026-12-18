import type { Metadata } from "next";
import { Suspense } from "react";
import { requireServerRole } from "@/utils/serverFetch";
import AuditLogsView from "./AuditLogsView";

export const metadata: Metadata = {
	title: "Audit Logs",
};

export default async function AuditLogsPage() {
	await requireServerRole(["ROLE_ADMIN"]);

	return (
		<Suspense fallback={<p className="text-sm text-primary-dark/70">Loading audit logs...</p>}>
			<AuditLogsView />
		</Suspense>
	);
}

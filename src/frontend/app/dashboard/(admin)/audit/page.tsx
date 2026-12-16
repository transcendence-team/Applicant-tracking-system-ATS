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
		<Suspense fallback={<p className="text-sm text-[#1A1A1A]/60">Loading audit logs...</p>}>
			<AuditLogsView />
		</Suspense>
	);
}

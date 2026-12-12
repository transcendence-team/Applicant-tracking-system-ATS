import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Users",
};

export default async function UsersPage() {
	await requireServerRole(["ROLE_ADMIN"]);

	return <PageHeader title="Users" />;
}

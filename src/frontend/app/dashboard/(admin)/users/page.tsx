import type { Metadata } from "next";
import AdminUsersPage from "@/components/dashboard/admin/UserManagement";
import { requireServerRole } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Users",
};

export default async function UsersPage() {
	await requireServerRole(["ROLE_ADMIN"]);

	return <AdminUsersPage />;
}
import AdminUsersPage from "@/components/dashboard/admin/UserManagement";
import { requireServerRole } from "@/utils/serverFetch";

export default async function UsersPage()
{
  const { sub } = await requireServerRole(["ROLE_ADMIN"]);

  return <AdminUsersPage />;
}
import PageHeader from "@/components/dashboard/PageHeader";
import UsersTable from "@/components/dashboard/admin/UsersTable";
import { requireServerRole } from "@/utils/serverFetch";

export default async function UsersPage()
{
  const { sub } = await requireServerRole(["ROLE_ADMIN"]);

  return (
    <>
      <PageHeader title="Users" />
      <UsersTable currentUserId={sub} />
    </>
  );
}
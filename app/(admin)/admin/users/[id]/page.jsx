import { requireAdmin } from "@/lib/security/rbac";
import { getAdminUserDetail } from "@/lib/admin/service";
import { UserDetailsPanel } from "@/components/admin/UserDetailsPanel";

export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({ params }) {
  const [adminUser, { id }] = await Promise.all([requireAdmin(), params]);
  const detail = await getAdminUserDetail(id);

  return (
    <UserDetailsPanel
      initialDetail={detail ? JSON.parse(JSON.stringify(detail)) : null}
      currentAdminId={adminUser.id}
    />
  );
}

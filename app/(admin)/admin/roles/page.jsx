import { requireAdmin } from "@/lib/security/rbac";
import { listAdminRolesSummary, listAdminRoleHistory } from "@/lib/admin/service";
import { RolesClient } from "./roles-client";

export const dynamic = "force-dynamic";

export default async function AdminRolesPage() {
  const [adminUser, summary, history] = await Promise.all([
    requireAdmin(),
    listAdminRolesSummary(),
    listAdminRoleHistory({ page: 1, limit: 15 }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">Role Management</h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Review and modify SUBMITTER, REVIEWER, and ADMIN privileges. Self-modification and last-admin demotion are enforced server-side.
        </p>
      </header>

      <RolesClient
        initialSummary={JSON.parse(JSON.stringify(summary))}
        initialHistory={JSON.parse(JSON.stringify(history))}
        currentAdminId={adminUser.id}
      />
    </div>
  );
}

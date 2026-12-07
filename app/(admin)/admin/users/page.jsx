import { requireAdmin } from "@/lib/security/rbac";
import { listAdminUsers } from "@/lib/admin/service";
import { UsersClient } from "./users-client";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({ searchParams }) {
  const sp = await searchParams;
  const initialRole = ["SUBMITTER", "REVIEWER", "ADMIN"].includes(sp?.role) ? sp.role : "ALL";
  const [adminUser, initialData] = await Promise.all([
    requireAdmin(),
    listAdminUsers({ role: initialRole, page: 1, limit: 20 }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">User Management</h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Search, filter, inspect, suspend, reactivate, and manage account roles with full audit logging.
        </p>
      </header>

      <UsersClient
        initialData={JSON.parse(JSON.stringify(initialData))}
        currentAdminId={adminUser.id}
        initialRole={initialRole}
      />
    </div>
  );
}

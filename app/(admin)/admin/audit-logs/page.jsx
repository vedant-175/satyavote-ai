import { requireAdmin } from "@/lib/security/rbac";
import { listAdminAuditLogs } from "@/lib/admin/audit";
import { AuditLogsClient } from "./audit-logs-client";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage({ searchParams }) {
  const sp = await searchParams;
  const [, initialData] = await Promise.all([
    requireAdmin(),
    listAdminAuditLogs({
      event: sp?.event || "",
      entity: sp?.entity || "",
      actorType: sp?.actorType || "ALL",
      page: 1,
      limit: 25,
    }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">Immutable Audit Logs</h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Read-only chronological trail of administrative actions, authentication security events, role changes, and pipeline lifecycle records.
        </p>
      </header>

      <AuditLogsClient initialData={JSON.parse(JSON.stringify(initialData))} />
    </div>
  );
}

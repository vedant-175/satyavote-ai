import { requireAdmin } from "@/lib/security/rbac";
import { listAdminReviewers } from "@/lib/admin/service";
import { ReviewersClient } from "./reviewers-client";

export const dynamic = "force-dynamic";

export default async function AdminReviewersPage() {
  const [adminUser, initialData] = await Promise.all([
    requireAdmin(),
    listAdminReviewers({ status: "ALL", page: 1, limit: 20 }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">Reviewer Activity & Workload</h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Monitor reviewer capacity, review actions, and pending queue workload while preserving full reviewer adjudication independence.
        </p>
      </header>

      <ReviewersClient
        initialData={JSON.parse(JSON.stringify(initialData))}
        currentAdminId={adminUser.id}
      />
    </div>
  );
}

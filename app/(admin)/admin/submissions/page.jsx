import { requireAdmin } from "@/lib/security/rbac";
import { listAdminSubmissions } from "@/lib/admin/service";
import { SubmissionsClient } from "./submissions-client";

export const dynamic = "force-dynamic";

export default async function AdminSubmissionsPage({ searchParams }) {
  const sp = await searchParams;
  const initialStatus = sp?.status || "ALL";
  const initialType = sp?.type || "ALL";
  const [, initialData] = await Promise.all([
    requireAdmin(),
    listAdminSubmissions({
      status: initialStatus,
      type: initialType,
      page: 1,
      limit: 20,
    }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">Submission Oversight</h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Inspect election submissions, extracted claims, pipeline states, and reviewer outcomes across the platform.
        </p>
      </header>

      <SubmissionsClient
        initialData={JSON.parse(JSON.stringify(initialData))}
        initialStatus={initialStatus}
        initialType={initialType}
      />
    </div>
  );
}

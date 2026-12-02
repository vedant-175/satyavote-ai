import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/security/rbac";
import { getAdminSubmissionDetail } from "@/lib/admin/service";
import { SubmissionDetails } from "@/components/admin/SubmissionDetails";

export const dynamic = "force-dynamic";

export default async function AdminSubmissionDetailPage({ params }) {
  await requireAdmin();
  const { id } = await params;
  const detail = await getAdminSubmissionDetail(id);

  if (!detail) {
    notFound();
  }

  return <SubmissionDetails submission={JSON.parse(JSON.stringify(detail))} />;
}

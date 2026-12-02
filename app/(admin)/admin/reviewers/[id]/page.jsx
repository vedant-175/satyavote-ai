import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/security/rbac";
import { getAdminReviewerDetail } from "@/lib/admin/service";
import { ReviewerActivity } from "@/components/admin/ReviewerActivity";

export const dynamic = "force-dynamic";

export default async function AdminReviewerDetailPage({ params }) {
  await requireAdmin();
  const { id } = await params;
  const detail = await getAdminReviewerDetail(id);

  if (!detail) {
    notFound();
  }

  return <ReviewerActivity detail={JSON.parse(JSON.stringify(detail))} />;
}

import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/security/rbac";
import { getAdminReviewerDetail } from "@/lib/admin/service";
import { ReviewerActivity } from "@/components/admin/ReviewerActivity";

export const dynamic = "force-dynamic";

export default async function AdminReviewerDetailPage({ params }) {
  const { id } = await params;
  const [adminUser, detail] = await Promise.all([requireAdmin(), getAdminReviewerDetail(id)]);

  if (!detail) {
    notFound();
  }

  return (
    <ReviewerActivity
      detail={JSON.parse(JSON.stringify(detail))}
      currentAdminId={adminUser.id}
    />
  );
}

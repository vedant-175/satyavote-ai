import { redirect } from "next/navigation";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import { getReviewerQueue } from "@/lib/reviewer/service";
import { listDuplicatesForReviewer } from "@/lib/claims/support";
import { ReviewerQueueClient } from "./reviewer-client";

export const dynamic = "force-dynamic";

export default async function ReviewerQueuePage() {
  const jwtUser = await peekJwtSession();
  if (!jwtUser) {
    redirect("/login?callbackUrl=/reviewer");
  }

  if (jwtUser.role !== "REVIEWER") {
    const user = await getCurrentUser();
    if (!user) redirect("/login?callbackUrl=/reviewer");
    redirect("/unauthorized");
  }

  const [user, result, dupData] = await Promise.all([
    getCurrentUser(),
    getReviewerQueue({
      sort: "priority",
      status: "AI_SUGGESTED",
      type: "ALL",
      verdict: "ALL",
      page: 1,
      limit: 50,
    }),
    listDuplicatesForReviewer({ status: "ALL", limit: 50 }).catch(() => ({
      duplicates: [],
      supportAlerts: [],
    })),
  ]);

  if (!user) {
    redirect("/login?callbackUrl=/reviewer");
  }
  if (user.role !== "REVIEWER") {
    redirect("/unauthorized");
  }

  return (
    
    <ReviewerQueueClient
      initialItems={JSON.parse(JSON.stringify(result.items || []))}
      initialCounts={result.counts || { pending: 0, inReview: 0, published: 0, escalated: 0, processing: 0 }}
      initialDuplicates={JSON.parse(JSON.stringify(dupData.duplicates || []))}
      initialSupportAlerts={JSON.parse(JSON.stringify(dupData.supportAlerts || []))}
    />
  );
}

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { getReviewerQueue } from "@/lib/reviewer/service";
import { recoverPendingPipelineJobs } from "@/lib/pipeline/queue";
import { ReviewerQueueClient } from "./reviewer-client";

export const dynamic = "force-dynamic";

export default async function ReviewerQueuePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/reviewer");
  }
  if (user.role !== "REVIEWER") {
    redirect("/unauthorized");
  }

  await recoverPendingPipelineJobs(5).catch(() => {});

  const result = await getReviewerQueue({
    sort: "priority",
    status: "AI_SUGGESTED",
    type: "ALL",
    verdict: "ALL",
    page: 1,
    limit: 50,
  });

  return (
    <ReviewerQueueClient
      initialItems={JSON.parse(JSON.stringify(result.items || []))}
      initialCounts={result.counts || { pending: 0, inReview: 0, published: 0, escalated: 0, processing: 0 }}
    />
  );
}

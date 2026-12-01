import { getReviewerQueue } from "@/lib/reviewer/service";
import { ReviewerQueueClient } from "./reviewer-client";

export const dynamic = "force-dynamic";

export default async function ReviewerQueuePage() {
  const result = await getReviewerQueue({
    sort: "priority",
    status: "AI_SUGGESTED",
    type: "ALL",
    verdict: "ALL",
    limit: 50,
  });

  return (
    <ReviewerQueueClient
      initialItems={result.items || []}
      initialCounts={result.counts || { pending: 0, inReview: 0, published: 0, escalated: 0 }}
    />
  );
}

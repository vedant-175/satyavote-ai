import { getReviewerClaimById } from "@/lib/reviewer/service";
import { ClaimReviewClient } from "./claim-review-client";

export const dynamic = "force-dynamic";

export default async function ClaimReviewPage({ params }) {
  const { id: claimId } = await params;
  const claim = await getReviewerClaimById(claimId);

  return <ClaimReviewClient claimId={claimId} initialClaim={claim} />;
}

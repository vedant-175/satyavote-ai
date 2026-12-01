import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { getReviewerClaimById } from "@/lib/reviewer/service";
import { ClaimReviewClient } from "./claim-review-client";

export const dynamic = "force-dynamic";

export default async function ClaimReviewPage({ params }) {
  const user = await getCurrentUser();
  const { id: claimId } = await params;

  if (!user) {
    redirect(`/login?callbackUrl=/reviewer/claim/${claimId}`);
  }
  if (user.role !== "REVIEWER") {
    redirect("/unauthorized");
  }

  const claim = await getReviewerClaimById(claimId);

  return (
    <ClaimReviewClient
      claimId={claimId}
      initialClaim={claim ? JSON.parse(JSON.stringify(claim)) : null}
    />
  );
}

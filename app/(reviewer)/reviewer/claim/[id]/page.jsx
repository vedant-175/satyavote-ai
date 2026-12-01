import { redirect } from "next/navigation";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import { getReviewerClaimById } from "@/lib/reviewer/service";
import { ClaimReviewClient } from "./claim-review-client";

export const dynamic = "force-dynamic";

export default async function ClaimReviewPage({ params }) {
  const [{ id: claimId }, jwtUser] = await Promise.all([params, peekJwtSession()]);

  if (!jwtUser) {
    redirect(`/login?callbackUrl=/reviewer/claim/${claimId}`);
  }
  if (jwtUser.role !== "REVIEWER") {
    const user = await getCurrentUser();
    if (!user) redirect(`/login?callbackUrl=/reviewer/claim/${claimId}`);
    redirect("/unauthorized");
  }

  const [user, claim] = await Promise.all([
    getCurrentUser(),
    getReviewerClaimById(claimId),
  ]);

  if (!user) {
    redirect(`/login?callbackUrl=/reviewer/claim/${claimId}`);
  }
  if (user.role !== "REVIEWER") {
    redirect("/unauthorized");
  }

  return (
    <ClaimReviewClient
      claimId={claimId}
      initialClaim={claim ? JSON.parse(JSON.stringify(claim)) : null}
    />
  );
}

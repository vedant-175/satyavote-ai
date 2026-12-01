import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import { getReviewerClaimById } from "@/lib/reviewer/service";

/**
 * GET /api/reviewer/claims/[id]
 * Retrieves claim details, citations, and review history.
 * Module 4: Human Review & Public Reporting - Ayush
 */
export async function GET(req, { params }) {
  const { errorResponse } = await enforceRbac(["REVIEWER", "ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const { id: claimId } = await params;
    const claim = await getReviewerClaimById(claimId);

    if (!claim) {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: `Claim #${claimId} does not exist.`,
          },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      status: "success",
      data: claim,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to retrieve claim details.";
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message,
        },
      },
      { status: 500 }
    );
  }
}

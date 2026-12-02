import { NextResponse } from "next/server";
import { enforceRbac, peekJwtSession } from "@/lib/security/rbac";
import { prisma } from "@/lib/db/prisma";
import { getReviewerClaimById } from "@/lib/reviewer/service";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * GET /api/reviewer/claims/[id]
 * Retrieves claim details, citations, provenance metadata, and review history.
 */
export async function GET(req, { params }) {
  try {
    const [{ id: claimId }, jwtUser] = await Promise.all([params, peekJwtSession()]);
    if (!jwtUser || jwtUser.role !== "REVIEWER") {
      const { errorResponse } = await enforceRbac(["REVIEWER"]);
      if (errorResponse) return errorResponse;
    }

    const [{ errorResponse }, rateLimit, claim, v2Audit] = await Promise.all([
      enforceRbac(["REVIEWER"]),
      checkRateLimit(`reviewer-detail:${jwtUser.id}`, RATE_LIMIT_POLICIES.REVIEWER),
      getReviewerClaimById(claimId),
      prisma.auditLog
        .findFirst({
          where: { entity: "Claim", entityId: claimId, event: "CLAIM_V2_ASSESSMENT" },
          select: { metadata: true },
          orderBy: { createdAt: "desc" },
        })
        .catch(() => null),
    ]);

    if (errorResponse) return errorResponse;
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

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

    const hydratedEvidence = (claim.evidence || []).map((ev) => {
      const { rawJson, ...restEv } = ev;
      return {
        ...restEv,
        v2Assessment: rawJson && typeof rawJson === "object" ? rawJson.v2Assessment || null : null,
      };
    });

    return NextResponse.json({
      status: "success",
      data: {
        ...claim,
        evidence: hydratedEvidence,
        v2Metadata: v2Audit?.metadata || null,
      },
    });
  } catch (err) {
    console.error("[ReviewerDetail API] Error:", err);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to retrieve claim details.",
        },
      },
      { status: 500 }
    );
  }
}

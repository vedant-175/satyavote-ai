import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import { prisma } from "@/lib/db/prisma";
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
  const { user, errorResponse } = await enforceRbac(["REVIEWER", "ADMIN"]);
  if (errorResponse) return errorResponse;

  const rateLimit = await checkRateLimit(`reviewer-detail:${user.id}`, RATE_LIMIT_POLICIES.REVIEWER);
  if (!rateLimit.success) {
    return buildRateLimitErrorResponse(NextResponse, rateLimit);
  }

  try {
    const { id: claimId } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        evidence: {
          orderBy: { createdAt: "asc" },
        },
        reviewActions: {
          include: {
            reviewer: {
              select: { id: true, name: true, role: true },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        submission: {
          select: {
            id: true,
            type: true,
            rawText: true,
            url: true,
            imageUrl: true,
            imageStorageKey: true,
            imageMimeType: true,
            language: true,
            status: true,
            createdAt: true,
            imageAnalysis: true,
            claims: {
              select: {
                id: true,
                text: true,
                checkable: true,
                aiVerdict: true,
                aiConfidence: true,
                finalVerdict: true,
              },
            },
          },
        },
      },
    });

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

    const v2Audit = await prisma.auditLog
      .findFirst({
        where: { entity: "Claim", entityId: claimId, event: "CLAIM_V2_ASSESSMENT" },
        orderBy: { createdAt: "desc" },
      })
      .catch(() => null);

    const hydratedEvidence = (claim.evidence || []).map((ev) => ({
      ...ev,
      v2Assessment: ev.rawJson && typeof ev.rawJson === "object" ? ev.rawJson.v2Assessment || null : null,
    }));

    const sanitizedSubmission = {
      ...claim.submission,
      imageAccessUrl: claim.submission.imageStorageKey
        ? `/api/submissions/${claim.submission.id}/image`
        : claim.submission.imageUrl || null,
      imageStorageKey: undefined,
    };

    return NextResponse.json({
      status: "success",
      data: {
        ...claim,
        evidence: hydratedEvidence,
        v2Metadata: v2Audit?.metadata || null,
        submission: sanitizedSubmission,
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

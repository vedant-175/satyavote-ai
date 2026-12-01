import { NextResponse } from "next/server";
import { enforceRbac, peekJwtSession } from "@/lib/security/rbac";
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
  try {
    const [{ id: claimId }, jwtUser] = await Promise.all([params, peekJwtSession()]);
    if (!jwtUser || jwtUser.role !== "REVIEWER") {
      const { errorResponse } = await enforceRbac(["REVIEWER"]);
      if (errorResponse) return errorResponse;
    }

    const [{ errorResponse }, rateLimit, claim, v2Audit] = await Promise.all([
      enforceRbac(["REVIEWER"]),
      checkRateLimit(`reviewer-detail:${jwtUser.id}`, RATE_LIMIT_POLICIES.REVIEWER),
      prisma.claim.findUnique({
        where: { id: claimId },
        select: {
          id: true,
          submissionId: true,
          text: true,
          originalText: true,
          language: true,
          checkable: true,
          aiVerdict: true,
          aiConfidence: true,
          aiReasoning: true,
          usedEvidenceIds: true,
          finalVerdict: true,
          finalNote: true,
          reviewedById: true,
          publishedAt: true,
          version: true,
          matchedClaimId: true,
          similarityScore: true,
          repeatCount: true,
          topic: true,
          state: true,
          createdAt: true,
          updatedAt: true,
          evidence: {
            orderBy: { createdAt: "asc" },
          },
          _count: {
            select: { supports: true },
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
      }),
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
        supportCount: claim._count?.supports ?? 0,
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

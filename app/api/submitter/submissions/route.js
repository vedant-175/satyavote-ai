import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { enforceRbac, peekJwtSession } from "@/lib/security/rbac";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * GET /api/submitter/submissions
 * Authenticated citizen-only dashboard endpoint with DB-level pagination and ownership isolation.
 */
export async function GET(req) {
  try {
    const jwtUser = await peekJwtSession();
    if (!jwtUser || jwtUser.role !== "SUBMITTER") {
      const { errorResponse } = await enforceRbac(["SUBMITTER"]);
      if (errorResponse) return errorResponse;
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));

    const where = { submitterId: jwtUser.id };
    const skip = (page - 1) * limit;

    const [{ errorResponse }, rateLimit, submissions] = await Promise.all([
      enforceRbac(["SUBMITTER"]),
      checkRateLimit(`sub-dash:${jwtUser.id}`, RATE_LIMIT_POLICIES.SUBMISSION),
      prisma.submission.findMany({
        where,
        select: {
          id: true,
          type: true,
          rawText: true,
          url: true,
          status: true,
          createdAt: true,
          claims: {
            select: {
              id: true,
              text: true,
              finalVerdict: true,
              publishedAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    if (errorResponse) return errorResponse;

    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    let total = submissions.length;
    let pending = 0;
    let completed = 0;

    if (page === 1 && submissions.length < limit) {
      for (const s of submissions) {
        if (s.status === "PUBLISHED" || s.status === "REJECTED") {
          completed++;
        } else {
          pending++;
        }
      }
    } else {
      const grouped = await prisma.submission.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      });
      total = 0;
      for (const g of grouped) {
        const c = g._count?._all ?? 0;
        total += c;
        if (g.status === "PUBLISHED" || g.status === "REJECTED") {
          completed += c;
        } else {
          pending += c;
        }
      }
    }

    const formattedList = submissions.map((sub) => {
      let displayStatus = "Submitted";
      if (sub.status === "RECEIVED") {
        displayStatus = "Submitted";
      } else if (["AI_SUGGESTED", "IN_REVIEW", "PROCESSING"].includes(sub.status)) {
        displayStatus = "Under Review";
      } else if (sub.status === "PUBLISHED") {
        displayStatus = "Reviewed";
      } else if (sub.status === "REJECTED") {
        displayStatus = "Rejected";
      } else if (sub.status === "FAILED") {
        displayStatus = "Failed (Retry Available)";
      }

      const publishedClaim = sub.claims?.find((c) => c.publishedAt && c.finalVerdict);
      let verdictDisplay = null;
      if (publishedClaim) {
        if (publishedClaim.finalVerdict === "SUPPORTED") verdictDisplay = "True";
        else if (publishedClaim.finalVerdict === "CONTRADICTED") verdictDisplay = "False";
        else if (publishedClaim.finalVerdict === "MISLEADING") verdictDisplay = "Misleading";
        else verdictDisplay = "Unverified";
      } else if (sub.status === "REJECTED") {
        verdictDisplay = "Rejected (Non-Election)";
      }

      const title =
        sub.claims?.[0]?.text ||
        sub.rawText?.slice(0, 80) ||
        sub.url ||
        `Media Upload (${sub.type})`;

      return {
        id: sub.id,
        refId: `#${sub.id.slice(0, 8)}`,
        type: sub.type,
        title,
        createdAt: sub.createdAt,
        status: displayStatus,
        rawStatus: sub.status,
        finalVerdict: verdictDisplay,
        hasClaim: Boolean(sub.claims?.length),
        claimId: sub.claims?.[0]?.id || null,
      };
    });

    return NextResponse.json({
      status: "success",
      data: {
        metrics: { total, pending, completed },
        submissions: formattedList,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (error) {
    console.error("Error in GET /api/submitter/submissions:", error);
    return NextResponse.json(
      { error: "Failed to retrieve personal submissions." },
      { status: 500 }
    );
  }
}

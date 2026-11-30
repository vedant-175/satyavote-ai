import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { enforceRbac } from "@/lib/security/rbac";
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
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const rateLimit = await checkRateLimit(`sub-dash:${user.id}`, RATE_LIMIT_POLICIES.SUBMISSION);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));

    const where = { submitterId: user.id };

    const [total, pending, completed, submissions] = await Promise.all([
      prisma.submission.count({ where }),
      prisma.submission.count({
        where: { ...where, status: { notIn: ["PUBLISHED", "REJECTED"] } },
      }),
      prisma.submission.count({
        where: { ...where, status: { in: ["PUBLISHED", "REJECTED"] } },
      }),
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
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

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

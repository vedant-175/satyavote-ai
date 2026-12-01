import { NextResponse } from "next/server";
import { enforceRbac, peekJwtSession } from "@/lib/security/rbac";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { listDuplicatesForReviewer } from "@/lib/claims/support";

/**
 * GET /api/reviewer/duplicates
 * Reviewer queue endpoint returning uncertain/linked duplicate claim records and support velocity alerts.
 */
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "ALL";
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "40", 10) || 40));

    const jwtUser = await peekJwtSession();
    if (!jwtUser || jwtUser.role !== "REVIEWER") {
      const { errorResponse } = await enforceRbac(["REVIEWER"]);
      if (errorResponse) return errorResponse;
    }

    const [{ errorResponse }, rateLimit, data] = await Promise.all([
      enforceRbac(["REVIEWER"]),
      checkRateLimit(`reviewer-dup:${jwtUser.id}`, RATE_LIMIT_POLICIES.REVIEWER),
      listDuplicatesForReviewer({ status, limit }),
    ]);
    if (errorResponse) return errorResponse;
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    return NextResponse.json({ status: "success", data });
  } catch (err) {
    console.error("[ReviewerDuplicates GET] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load duplicate review queue." } },
      { status: 500 }
    );
  }
}

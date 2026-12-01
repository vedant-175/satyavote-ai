import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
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
    const { user, errorResponse } = await enforceRbac(["REVIEWER"]);
    if (errorResponse) return errorResponse;

    const rateLimit = await checkRateLimit(`reviewer-dup:${user.id}`, RATE_LIMIT_POLICIES.REVIEWER);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "ALL";
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "40", 10) || 40));

    const data = await listDuplicatesForReviewer({ status, limit });
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    console.error("[ReviewerDuplicates GET] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load duplicate review queue." } },
      { status: 500 }
    );
  }
}

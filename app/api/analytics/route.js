import { NextResponse } from "next/server";
import { getLiveAnalytics } from "@/lib/analytics/stats";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/analytics
 * Live statistical dashboard metrics across verified claims, topics, and reviewers.
 */
export async function GET(req) {
  try {
    const clientIp = getClientIp(req);
    const [rateLimit, stats] = await Promise.all([
      checkRateLimit(`analytics:${clientIp}`, RATE_LIMIT_POLICIES.PUBLIC_ANALYTICS),
      getLiveAnalytics(),
    ]);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      data: stats,
    });
  } catch (error) {
    console.error("[Analytics API Error]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to retrieve analytics metrics" },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getPublicClaims } from "@/lib/claims/service";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * GET /api/claims
 * Public claims catalog with search, filtering, canonical deduplication, and pagination.
 * Only reviewer-approved published claims from published submissions are publicly accessible.
 */
export async function GET(req) {
  try {
    const clientIp = getClientIp(req);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const verdict = searchParams.get("verdict") || "ALL";
    const topic = searchParams.get("topic") || "ALL";
    const state = searchParams.get("state") || "ALL";
    const language = searchParams.get("language") || "ALL";
    const sort = searchParams.get("sort") || "recency";
    const view = searchParams.get("view") || "full";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));

    const [rateLimit, data] = await Promise.all([
      checkRateLimit(`claims:${clientIp}`, RATE_LIMIT_POLICIES.PUBLIC_CLAIMS),
      getPublicClaims({
        search,
        verdict,
        topic,
        state,
        language,
        sort,
        page,
        limit,
        summary: view === "card" || view === "summary",
      }),
    ]);

    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    return NextResponse.json({
      status: "success",
      data,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load public claims catalog.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}

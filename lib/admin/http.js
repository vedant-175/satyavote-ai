import { NextResponse } from "next/server";
import { enforceAdminRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * Shared server-side ADMIN guard + distributed rate limit helper for /api/admin/* endpoints.
 */
export async function guardAdminApi(req, { mutation = false } = {}) {
  const { user, errorResponse } = await enforceAdminRbac();
  if (errorResponse) {
    return { user: null, clientIp: "127.0.0.1", errorResponse };
  }

  const clientIp = getClientIp(req);
  const policy = mutation ? RATE_LIMIT_POLICIES.ADMIN_MUTATION : RATE_LIMIT_POLICIES.ADMIN;
  const bucketKey = mutation ? `admin-mut:${user.id}:${clientIp}` : `admin-read:${user.id}`;
  const rateLimit = await checkRateLimit(bucketKey, policy);

  if (!rateLimit.success) {
    return {
      user: null,
      clientIp,
      errorResponse: buildRateLimitErrorResponse(NextResponse, rateLimit),
    };
  }

  return { user, clientIp, errorResponse: null };
}

export function adminErrorResponse(err, fallbackMessage = "Administrative request failed.") {
  console.error("[Admin API Error]:", err instanceof Error ? err.message : "Unknown error");
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: fallbackMessage } },
    { status: 500 }
  );
}

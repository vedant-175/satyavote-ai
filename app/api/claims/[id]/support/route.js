import { NextResponse } from "next/server";
import { enforceRbac, getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import {
  addClaimSupport,
  getClaimSupportStatus,
  removeClaimSupport,
} from "@/lib/claims/support";

/**
 * GET /api/claims/[id]/support
 * Returns current community +1 support count and whether the authenticated caller supported the claim.
 */
export async function GET(req, { params }) {
  try {
    const clientIp = getClientIp(req);
    const [{ id: claimId }, jwtUser] = await Promise.all([params, peekJwtSession()]);

    const [rateLimit, user, outcome] = await Promise.all([
      checkRateLimit(`support-get:${clientIp}`, RATE_LIMIT_POLICIES.PUBLIC_CLAIMS),
      jwtUser ? getCurrentUser() : Promise.resolve(null),
      getClaimSupportStatus({ claimId, userId: jwtUser?.id || null }),
    ]);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      status: "success",
      data: {
        ...outcome.data,
        userSupported: user ? outcome.data.userSupported : false,
      },
    });
  } catch (err) {
    console.error("[ClaimSupport GET] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to read claim support status." } },
      { status: 500 }
    );
  }
}

/**
 * POST /api/claims/[id]/support
 * Authenticated +1 support action ("deserves attention and verification").
 * Strictly idempotent: one vote per authenticated user per claim enforced at DB level.
 */
export async function POST(req, { params }) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `support-vote:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.SUPPORT
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many community support actions. Please wait briefly before trying again."
      );
    }

    const { id: claimId } = await params;
    const outcome = await addClaimSupport({ claimId, userId: user.id, clientIp });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    console.error("[ClaimSupport POST] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to record community support." } },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/claims/[id]/support
 * Allows an authenticated user to withdraw their +1 support vote cleanly.
 */
export async function DELETE(req, { params }) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `support-vote:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.SUPPORT
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const { id: claimId } = await params;
    const outcome = await removeClaimSupport({ claimId, userId: user.id, clientIp });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    console.error("[ClaimSupport DELETE] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to withdraw community support." } },
      { status: 500 }
    );
  }
}

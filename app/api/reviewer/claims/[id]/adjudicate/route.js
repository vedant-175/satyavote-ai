import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import { claimAdjudicationSchema } from "@/lib/reviewer/schemas";
import { adjudicateClaim } from "@/lib/reviewer/service";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * POST /api/reviewer/claims/[id]/adjudicate
 * Approves, overrides, or escalates a claim with concurrency locks, evidence gates, and audit logging.
 */
export async function POST(req, { params }) {
  const { user, errorResponse } = await enforceRbac(["REVIEWER", "ADMIN"]);
  if (errorResponse) return errorResponse;

  const rateLimit = await checkRateLimit(`reviewer-adj:${user.id}`, RATE_LIMIT_POLICIES.REVIEWER);
  if (!rateLimit.success) {
    return buildRateLimitErrorResponse(NextResponse, rateLimit);
  }

  try {
    const { id: claimId } = await params;
    const body = await req.json().catch(() => ({}));

    const parsed = claimAdjudicationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid adjudication input.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const result = await adjudicateClaim({
      claimId,
      reviewerId: user.id,
      action: parsed.data.action,
      newVerdict: parsed.data.newVerdict,
      note: parsed.data.note,
      expectedVersion: parsed.data.version,
    });

    return NextResponse.json({
      status: "success",
      data: result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to adjudicate claim.";
    console.error(`[Adjudicate API] Error:`, message);

    const status = message.startsWith("CONCURRENCY_CONFLICT")
      ? 409
      : message.startsWith("EVIDENCE_REQUIRED") || message.startsWith("INVALID_STATE_TRANSITION")
      ? 422
      : 400;

    return NextResponse.json(
      {
        error: {
          code: status === 409 ? "CONCURRENCY_CONFLICT" : "ADJUDICATION_FAILED",
          message,
        },
      },
      { status }
    );
  }
}

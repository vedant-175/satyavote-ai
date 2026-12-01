import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { resolveDuplicateMatch } from "@/lib/claims/support";

const resolveDuplicateSchema = z.object({
  action: z.enum(["CONFIRM", "UNLINK", "DISMISS"]),
  note: z.string().trim().min(5, "Resolution note must be at least 5 characters.").max(1000),
});

/**
 * PATCH /api/reviewer/duplicates/[id]
 * Allows accredited reviewers to CONFIRM, UNLINK (preserving submission history), or DISMISS duplicate links.
 */
export async function PATCH(req, { params }) {
  try {
    const { user, errorResponse } = await enforceRbac(["REVIEWER"]);
    if (errorResponse) return errorResponse;

    const rateLimit = await checkRateLimit(`reviewer-dup:${user.id}`, RATE_LIMIT_POLICIES.REVIEWER);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const { id: duplicateId } = await params;
    const rawBody = await req.json().catch(() => null);
    const parsed = resolveDuplicateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid resolution payload.",
          },
        },
        { status: 400 }
      );
    }

    const outcome = await resolveDuplicateMatch({
      duplicateId,
      reviewerId: user.id,
      action: parsed.data.action,
      note: parsed.data.note,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    console.error("[ReviewerDuplicates PATCH] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to resolve duplicate claim link." } },
      { status: 500 }
    );
  }
}

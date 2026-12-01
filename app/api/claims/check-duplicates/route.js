import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { assessElectionScope } from "@/lib/domain/election-scope";
import { normalizeToEnglish } from "@/lib/integrations/translate";
import { detectDuplicateClaims } from "@/lib/claims/matching";

const duplicateCheckSchema = z.object({
  type: z.enum(["TEXT", "LINK", "IMAGE"]).default("TEXT"),
  text: z.string().trim().min(5, "Claim text must be at least 5 characters.").max(4000),
  url: z.string().trim().max(1000).optional().nullable(),
});

/**
 * POST /api/claims/check-duplicates
 * Extracts and normalizes the incoming election proposition, runs safeguarded duplicate detection,
 * and returns up to 3 compatible existing claims (HIGH_CONFIDENCE, POSSIBLE, or NONE).
 */
export async function POST(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `dup-check:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.SUBMISSION
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = duplicateCheckSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid duplicate check request.",
          },
        },
        { status: 400 }
      );
    }

    const { type, text } = parsed.data;

    // 1. English-only mode guard
    const tr = await normalizeToEnglish(text, "en");
    if (!tr.supported) {
      return NextResponse.json(
        {
          error: {
            code: "UNSUPPORTED_LANGUAGE",
            message: tr.failureReason || "Only English submissions are currently supported.",
          },
        },
        { status: 400 }
      );
    }

    // 2. Strict election-domain filter (non-election input rejected without polluting DB)
    const scope = await assessElectionScope(tr.englishText, {
      sourceType: type,
      treatEmptyAsNonElection: true,
    });
    if (!scope.isElectionRelated) {
      return NextResponse.json({
        status: "success",
        data: {
          isElectionRelated: false,
          scopeReason: scope.reason,
          matchOutcome: "NONE",
          normalizedProposition: "",
          matches: [],
          contradictionsBlocked: 0,
        },
      });
    }

    // 3. Multi-candidate safeguarded duplicate detection
    const detection = await detectDuplicateClaims({
      text: tr.englishText,
      userId: user.id,
      includeUnpublished: true,
      limit: 3,
    });

    return NextResponse.json({
      status: "success",
      data: {
        isElectionRelated: true,
        scopeReason: scope.reason,
        ...detection,
      },
    });
  } catch (err) {
    console.error("[DuplicateCheck API] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Duplicate claim check failed." } },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { validateUrlForSsrf } from "@/lib/security/ssrf";
import { assessElectionScope } from "@/lib/domain/election-scope";
import { linkSubmissionToCanonicalClaim } from "@/lib/claims/support";
import { normalizeToEnglish } from "@/lib/integrations/translate";

const linkDuplicateSchema = z.object({
  type: z.enum(["TEXT", "LINK", "IMAGE"]).default("TEXT"),
  rawText: z.string().trim().max(4000).optional().nullable(),
  url: z.string().trim().max(1000).optional().nullable(),
  language: z.enum(["en"]).default("en"),
  canonicalClaimId: z.string().min(4).max(100),
  similarityScore: z.number().min(0).max(1).default(0.85),
  matchType: z.enum(["HIGH_CONFIDENCE", "POSSIBLE", "USER_LINKED"]).default("USER_LINKED"),
  matchReason: z.string().max(400).optional().nullable(),
  alsoSupport: z.boolean().optional().default(true),
});

/**
 * POST /api/submissions/link-duplicate
 * Links a user's submission cleanly to an existing canonical claim without creating
 * redundant independent Claim rows, preserving submission history and optionally adding +1 support.
 */
export async function POST(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `sub-link:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.SUBMISSION
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = linkDuplicateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid duplicate link payload.",
          },
        },
        { status: 400 }
      );
    }

    const { type, rawText, url, language, canonicalClaimId, similarityScore, matchType, matchReason, alsoSupport } =
      parsed.data;

    let normalizedText = rawText || null;
    if (normalizedText) {
      const tr = await normalizeToEnglish(normalizedText, "en");
      if (!tr.supported) {
        return NextResponse.json(
          { error: { code: "UNSUPPORTED_LANGUAGE", message: tr.failureReason || "Only English submissions are supported." } },
          { status: 400 }
        );
      }
      normalizedText = tr.englishText;
    }

    let verifiedUrl = null;
    if (type === "LINK") {
      if (!url) {
        return NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "URL is required for LINK duplicate linking." } },
          { status: 400 }
        );
      }
      const ssrf = await validateUrlForSsrf(url);
      if (!ssrf.valid) {
        return NextResponse.json(
          { error: { code: "SSRF_REJECTED", message: ssrf.reason || "Blocked unsafe URL." } },
          { status: 400 }
        );
      }
      verifiedUrl = ssrf.normalizedUrl;
    }

    if (normalizedText) {
      const scope = await assessElectionScope(normalizedText, { sourceType: type, treatEmptyAsNonElection: true });
      if (!scope.isElectionRelated) {
        return NextResponse.json(
          { error: { code: "NON_ELECTION_CONTENT", message: scope.reason } },
          { status: 400 }
        );
      }
    }

    const outcome = await linkSubmissionToCanonicalClaim({
      user,
      type,
      rawText: normalizedText,
      url: verifiedUrl,
      language,
      canonicalClaimId,
      similarityScore,
      matchType,
      matchReason,
      alsoSupport,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data }, { status: 201 });
  } catch (err) {
    console.error("[LinkDuplicate API] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to link duplicate submission." } },
      { status: 500 }
    );
  }
}

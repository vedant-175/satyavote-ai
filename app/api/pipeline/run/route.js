import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { authorizeAndExecutePipelineRun } from "@/lib/pipeline/trigger-service";

export const maxDuration = 60;

/**
 * POST /api/pipeline/run
 * Authenticated and authorization-enforced pipeline execution/retry endpoint.
 */
export async function POST(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `pipeline:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.PIPELINE
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many pipeline trigger requests. Please wait before retrying."
      );
    }

    const rawBody = await req.json().catch(() => null);
    const outcome = await authorizeAndExecutePipelineRun({ user, body: rawBody, clientIp });

    if (outcome.error) {
      return NextResponse.json(
        { error: outcome.error, ...(outcome.data ? { data: outcome.data } : {}) },
        { status: outcome.status }
      );
    }

    return NextResponse.json(
      { status: outcome.status === 202 ? "queued" : "success", data: outcome.data },
      { status: outcome.status }
    );
  } catch (error) {
    console.error("Unhandled error in POST /api/pipeline/run:", error);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Pipeline execution request failed." } },
      { status: 500 }
    );
  }
}

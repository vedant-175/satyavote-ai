import { NextResponse, after } from "next/server";
import { enforceRbac, peekJwtSession } from "@/lib/security/rbac";
import { reviewerQueueQuerySchema } from "@/lib/reviewer/schemas";
import { getReviewerQueue } from "@/lib/reviewer/service";
import { recoverPendingPipelineJobs } from "@/lib/pipeline/queue";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

export const maxDuration = 60;

/**
 * GET /api/reviewer/queue
 * Returns paginated queue of claims for accredited fact-checkers without blocking on background job recovery.
 */
export async function GET(req) {
  try {
    const jwtUser = await peekJwtSession();
    if (!jwtUser || jwtUser.role !== "REVIEWER") {
      const { errorResponse } = await enforceRbac(["REVIEWER"]);
      if (errorResponse) return errorResponse;
    }

    const { searchParams } = new URL(req.url);
    const parsedQuery = reviewerQueueQuerySchema.safeParse({
      sort: searchParams.get("sort") || undefined,
      status: searchParams.get("status") || undefined,
      type: searchParams.get("type") || undefined,
      verdict: searchParams.get("verdict") || undefined,
      page: searchParams.get("page") || undefined,
      limit: searchParams.get("limit") || undefined,
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid query parameters.",
            details: parsedQuery.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const [{ errorResponse }, rateLimit, result] = await Promise.all([
      enforceRbac(["REVIEWER"]),
      checkRateLimit(`reviewer-queue:${jwtUser.id}`, RATE_LIMIT_POLICIES.REVIEWER),
      getReviewerQueue(parsedQuery.data),
    ]);
    if (errorResponse) return errorResponse;

    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    if (result?.counts?.processing > 0) {
      try {
        after(() => recoverPendingPipelineJobs(2).catch(() => {}));
      } catch {
        // Ignore outside Next request scope
      }
    }

    return NextResponse.json({
      status: "success",
      data: result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load reviewer queue.";
    console.error("[ReviewerQueue API] Error:", message);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to load reviewer queue.",
        },
      },
      { status: 500 }
    );
  }
}

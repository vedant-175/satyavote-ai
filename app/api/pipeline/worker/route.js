import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/rbac";
import { recoverPendingPipelineJobs } from "@/lib/pipeline/queue";

export const maxDuration = 60;

/**
 * POST /api/pipeline/worker
 * Drains pending, backoff-ready FAILED, and stale RUNNING PipelineJob records.
 * Authorized ONLY via CRON_SECRET Bearer token or authenticated ADMIN user.
 */
export async function POST(req) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  const isCronAuthorized = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isCronAuthorized) {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Worker authentication required." } },
        { status: 401 }
      );
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Admin or cron secret authorization required." } },
        { status: 403 }
      );
    }
  }

  try {
    const processed = await recoverPendingPipelineJobs(5);
    return NextResponse.json({
      status: "success",
      data: {
        processedCount: processed.length,
        results: processed.map((r) => ({
          jobId: r.job?.id,
          status: r.job?.status,
          success: Boolean(r.success),
          deadLetter: Boolean(r.deadLetter),
        })),
      },
    });
  } catch (error) {
    console.error("Pipeline worker error:", error);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Pipeline worker execution failed." } },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { recoverPendingPipelineJobs } from "@/lib/pipeline/queue";

export const maxDuration = 60;

async function handleWorkerRequest(req) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  const isCronAuthorized = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isCronAuthorized) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Valid CRON_SECRET Bearer token required." } },
      { status: 401 }
    );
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
          leaseLost: Boolean(r.leaseLost),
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

/**
 * GET /api/pipeline/worker & POST /api/pipeline/worker (Vercel Scheduled Cron entrypoint)
 * Drains pending, backoff-ready FAILED, and stale RUNNING PipelineJob records.
 */
export async function GET(req) {
  return handleWorkerRequest(req);
}

export async function POST(req) {
  return handleWorkerRequest(req);
}

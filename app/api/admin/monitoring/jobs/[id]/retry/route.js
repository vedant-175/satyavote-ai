import { NextResponse, after } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { retryFailedPipelineJob } from "@/lib/admin/service";
import { processPipelineJob } from "@/lib/pipeline/queue";

export const maxDuration = 60;

export async function POST(req, { params }) {
  const { user, clientIp, errorResponse } = await guardAdminApi(req, { mutation: true });
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const outcome = await retryFailedPipelineJob({
      actorUser: user,
      jobId: id,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    // Trigger non-blocking job execution only if requested outside mock-disabled worker constraints
    try {
      after(() => processPipelineJob(outcome.data.id).catch(() => {}));
    } catch {
      // Safe no-op outside Next request context (e.g., direct API unit tests)
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to retry pipeline job.");
  }
}

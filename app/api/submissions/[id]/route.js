import { NextResponse, after } from "next/server";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import { processPipelineJob } from "@/lib/pipeline/queue";
import {
  fetchSubmissionForAuthorizedDetail,
  fetchSubmissionV2MetadataBySubmissionId,
  getAuthorizedSubmissionDetail,
} from "@/lib/submissions/service";

export const maxDuration = 60;

/**
 * GET /api/submissions/[id]
 * Strictly authorized submission detail endpoint delegating to getAuthorizedSubmissionDetail.
 */
export async function GET(_req, { params }) {
  try {
    const [{ id }, jwtUser] = await Promise.all([params, peekJwtSession()]);
    const preloadedUserId = jwtUser?.id || null;

    const [user, preloadedSubmission, preloadedV2Map] = await Promise.all([
      jwtUser ? getCurrentUser() : Promise.resolve(null),
      fetchSubmissionForAuthorizedDetail(id, preloadedUserId),
      fetchSubmissionV2MetadataBySubmissionId(id),
    ]);

    const result = await getAuthorizedSubmissionDetail({
      id,
      user,
      preloadedSubmission,
      preloadedV2Map,
      preloadedUserId,
      onScheduleRecovery: (jobId) => {
        try {
          after(() => processPipelineJob(jobId).catch(() => {}));
        } catch {
          // Ignore outside Next request scope
        }
      },
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ status: "success", data: result.data }, { status: 200 });
  } catch (error) {
    console.error("Error in GET /api/submissions/[id]:", error);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to fetch submission details." } },
      { status: 500 }
    );
  }
}

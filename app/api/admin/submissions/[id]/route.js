import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { getAdminSubmissionDetail } from "@/lib/admin/service";

export async function GET(req, { params }) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const data = await getAdminSubmissionDetail(id);
    if (!data) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Submission not found." } },
        { status: 404 }
      );
    }
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to load submission details.");
  }
}

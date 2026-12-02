import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { adminMonitoringJobsQuerySchema } from "@/lib/admin/schemas";
import { listAdminMonitoringJobs } from "@/lib/admin/service";

export async function GET(req) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const parsed = adminMonitoringJobsQuerySchema.safeParse({
      status: searchParams.get("status") || undefined,
      submissionId: searchParams.get("submissionId") || undefined,
      page: searchParams.get("page") || undefined,
      limit: searchParams.get("limit") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid monitoring job query parameters.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const data = await listAdminMonitoringJobs(parsed.data);
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to load pipeline jobs.");
  }
}

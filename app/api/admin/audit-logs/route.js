import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { adminAuditLogsQuerySchema } from "@/lib/admin/schemas";
import { listAdminAuditLogs } from "@/lib/admin/audit";

export async function GET(req) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const parsed = adminAuditLogsQuerySchema.safeParse({
      search: searchParams.get("search") || undefined,
      event: searchParams.get("event") || undefined,
      entity: searchParams.get("entity") || undefined,
      actorType: searchParams.get("actorType") || undefined,
      actorId: searchParams.get("actorId") || undefined,
      dateFrom: searchParams.get("dateFrom") || undefined,
      dateTo: searchParams.get("dateTo") || undefined,
      page: searchParams.get("page") || undefined,
      limit: searchParams.get("limit") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid audit log query parameters.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const data = await listAdminAuditLogs(parsed.data);
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to load audit logs.");
  }
}

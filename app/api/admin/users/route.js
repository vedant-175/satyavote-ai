import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { adminUsersQuerySchema } from "@/lib/admin/schemas";
import { listAdminUsers } from "@/lib/admin/service";

export async function GET(req) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const parsed = adminUsersQuerySchema.safeParse({
      search: searchParams.get("search") || undefined,
      role: searchParams.get("role") || undefined,
      status: searchParams.get("status") || undefined,
      dateFrom: searchParams.get("dateFrom") || undefined,
      dateTo: searchParams.get("dateTo") || undefined,
      sort: searchParams.get("sort") || undefined,
      order: searchParams.get("order") || undefined,
      page: searchParams.get("page") || undefined,
      limit: searchParams.get("limit") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid user query parameters.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const data = await listAdminUsers(parsed.data);
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to load users.");
  }
}

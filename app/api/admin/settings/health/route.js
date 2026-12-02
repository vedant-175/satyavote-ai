import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { getAdminSystemHealth } from "@/lib/admin/health";

export async function GET(req) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const data = await getAdminSystemHealth();
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to evaluate integration health.");
  }
}

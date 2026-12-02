import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { adminRoleUpdateSchema } from "@/lib/admin/schemas";
import { changeUserRole } from "@/lib/admin/service";

export async function PATCH(req, { params }) {
  const { user, clientIp, errorResponse } = await guardAdminApi(req, { mutation: true });
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const parsed = adminRoleUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid role update payload.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const outcome = await changeUserRole({
      actorUser: user,
      targetUserId: id,
      newRole: parsed.data.role,
      reason: parsed.data.reason,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to update user role.");
  }
}

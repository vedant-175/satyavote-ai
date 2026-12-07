import { NextResponse } from "next/server";
import { guardAdminApi, adminErrorResponse } from "@/lib/admin/http";
import { adminUserUpdateSchema } from "@/lib/admin/schemas";
import { getAdminUserDetail, updateAdminUserDetails } from "@/lib/admin/service";

export async function GET(req, { params }) {
  const { errorResponse } = await guardAdminApi(req);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const data = await getAdminUserDetail(id);
    if (!data) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "User account not found." } },
        { status: 404 }
      );
    }
    return NextResponse.json({ status: "success", data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to load user details.");
  }
}

export async function PATCH(req, { params }) {
  const { user, clientIp, errorResponse } = await guardAdminApi(req, { mutation: true });
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const parsed = adminUserUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid user details update payload.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const outcome = await updateAdminUserDetails({
      actorUser: user,
      targetUserId: id,
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      status: parsed.data.status,
      reason: parsed.data.reason,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ status: "success", data: outcome.data });
  } catch (err) {
    return adminErrorResponse(err, "Failed to update user details.");
  }
}

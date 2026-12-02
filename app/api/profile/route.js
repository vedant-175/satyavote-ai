import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import {
  profileUpdateSchema,
  updateUserProfile,
} from "@/lib/security/password";

/**
 * GET /api/profile
 * Returns profile details for authenticated SUBMITTER or REVIEWER users.
 */
export async function GET() {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    return NextResponse.json({
      status: "success",
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (err) {
    console.error("[Profile GET] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load profile." } },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/profile
 * Updates display name for the currently authenticated user.
 */
export async function PATCH(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(`profile:${user.id}`, RATE_LIMIT_POLICIES.PASSWORD_CHANGE);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const body = await req.json().catch(() => null);
    const parsed = profileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid profile details.",
          },
        },
        { status: 400 }
      );
    }

    const updated = await updateUserProfile({
      userId: user.id,
      name: parsed.data.name,
      clientIp,
    });

    return NextResponse.json({ status: "success", data: updated });
  } catch (err) {
    console.error("[Profile PATCH] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to update profile." } },
      { status: 500 }
    );
  }
}

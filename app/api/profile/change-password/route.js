import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { changePasswordSchema, changeUserPassword } from "@/lib/security/password";

/**
 * POST /api/profile/change-password
 * Allows authenticated SUBMITTER and REVIEWER users to change their own password
 * after verifying currentPassword, rotating tokenVersion to revoke older sessions.
 */
export async function POST(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(
      `pw-change:${user.id}:${clientIp}`,
      RATE_LIMIT_POLICIES.PASSWORD_CHANGE
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many password change attempts. Please wait before retrying."
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid password change details.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const outcome = await changeUserPassword({
      userId: user.id,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      status: "success",
      data: {
        message: "Password updated successfully.",
        email: outcome.data.email,
        role: outcome.data.role,
      },
    });
  } catch (err) {
    console.error("[ChangePassword POST] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to change password." } },
      { status: 500 }
    );
  }
}

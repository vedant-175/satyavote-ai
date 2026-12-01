import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import {
  inspectResetToken,
  resetPasswordSchema,
  resetPasswordWithToken,
} from "@/lib/security/password";

/**
 * GET /api/auth/reset-password?token=...
 * Checks token validity before rendering or submitting a reset form.
 */
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token") || "";
    const status = await inspectResetToken(token);

    if (!status.valid) {
      return NextResponse.json(
        { error: { code: "INVALID_OR_EXPIRED_TOKEN", message: status.reason } },
        { status: 400 }
      );
    }

    return NextResponse.json({
      status: "success",
      data: {
        valid: true,
        emailHint: status.emailHint,
        expiresAt: status.expiresAt,
      },
    });
  } catch (err) {
    console.error("[ResetPassword GET] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to verify reset link." } },
      { status: 500 }
    );
  }
}

/**
 * POST /api/auth/reset-password
 * Consumes a valid reset token, sets the new password hash, and revokes prior sessions.
 */
export async function POST(req) {
  try {
    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(`pw-reset-confirm:${clientIp}`, RATE_LIMIT_POLICIES.PASSWORD_RESET);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many reset attempts. Please wait before trying again."
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = resetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid password reset details.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const outcome = await resetPasswordWithToken({
      token: parsed.data.token,
      newPassword: parsed.data.newPassword,
      clientIp,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      status: "success",
      data: {
        message: "Password reset completed. Please sign in with your new password.",
        role: outcome.data.role,
      },
    });
  } catch (err) {
    console.error("[ResetPassword POST] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to reset password." } },
      { status: 500 }
    );
  }
}

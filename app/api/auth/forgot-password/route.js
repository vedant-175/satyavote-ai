import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import {
  forgotPasswordSchema,
  isPasswordResetEmailConfigured,
  requestPasswordReset,
  resolveAppBaseUrl,
} from "@/lib/security/password";

/**
 * POST /api/auth/forgot-password
 * Requests a single-use password reset token without revealing account existence.
 */
export async function POST(req) {
  try {
    const clientIp = getClientIp(req);
    const body = await req.json().catch(() => null);
    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Please provide a valid email address.",
          },
        },
        { status: 400 }
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const [ipLimit, emailLimit] = await Promise.all([
      checkRateLimit(`pw-reset:ip:${clientIp}`, RATE_LIMIT_POLICIES.PASSWORD_RESET),
      checkRateLimit(`pw-reset:email:${normalizedEmail}`, RATE_LIMIT_POLICIES.PASSWORD_RESET),
    ]);

    if (!ipLimit.success || !emailLimit.success) {
      const blocked = !ipLimit.success ? ipLimit : emailLimit;
      return buildRateLimitErrorResponse(
        NextResponse,
        blocked,
        "Too many password reset requests. Please try again later."
      );
    }

    const baseUrl = resolveAppBaseUrl(req);
    const expectedRole = parsed.data.expectedRole;
    const result = await requestPasswordReset({
      email: normalizedEmail,
      expectedRole,
      baseUrl,
      clientIp,
    });

    if (!result.emailFound) {
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_NOT_FOUND",
            message:
              "No account found with this email address. Please enter the exact email used for your account.",
          },
        },
        { status: 404 }
      );
    }

    if (result.statusBlocked) {
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_SUSPENDED",
            message: "This account is suspended and cannot reset its password.",
          },
        },
        { status: 403 }
      );
    }

    if (result.roleMismatch) {
      return NextResponse.json(
        {
          error: {
            code: "ROLE_MISMATCH",
            message: `This email does not match any active ${expectedRole} account credentials. Password reset is denied.`,
          },
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      status: "success",
      data: {
        message:
          "Password reset instructions have been sent to your registered account email address.",
        delivered: result.delivered,
        emailConfigured: isPasswordResetEmailConfigured(),
        ...(result.devPreviewResetUrl ? { devPreviewResetUrl: result.devPreviewResetUrl } : {}),
      },
    });
  } catch (err) {
    console.error("[ForgotPassword POST] Error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Unable to process password reset request." } },
      { status: 500 }
    );
  }
}

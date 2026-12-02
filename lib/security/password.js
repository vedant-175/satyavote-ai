import crypto from "crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { isProductionRuntime } from "@/lib/security/env";

export const PASSWORD_RESET_TTL_MINUTES = 30;

export const passwordStrengthSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long.")
  .max(72, "Password cannot exceed 72 characters.")
  .regex(/[A-Za-z]/, "Password must include at least one letter.")
  .regex(/[0-9]/, "Password must include at least one number.");

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(120, "Email address is too long."),
  expectedRole: z.enum(["SUBMITTER", "REVIEWER", "ADMIN"]).optional(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, "Invalid or incomplete reset token.").max(256),
    newPassword: passwordStrengthSchema,
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmPassword === undefined || data.newPassword === data.confirmPassword,
    {
      message: "Passwords do not match.",
      path: ["confirmPassword"],
    }
  );

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required.").max(72),
    newPassword: passwordStrengthSchema,
    confirmNewPassword: z.string().optional(),
  })
  .refine(
    (data) =>
      data.confirmNewPassword === undefined || data.newPassword === data.confirmNewPassword,
    {
      message: "New passwords do not match.",
      path: ["confirmNewPassword"],
    }
  );

export const profileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(80, "Display name cannot exceed 80 characters."),
});

/**
 * Hashes a raw password reset token using SHA-256 before persistence or lookup.
 */
export function hashPasswordResetToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken || "")).digest("hex");
}

/**
 * Generates a cryptographically random URL-safe reset token and its SHA-256 digest.
 */
export function generatePasswordResetToken() {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashPasswordResetToken(rawToken);
  return { rawToken, tokenHash };
}

function isLoopbackHost(urlOrHost = "") {
  try {
    const hostname = urlOrHost.includes("://")
      ? new URL(urlOrHost).hostname.toLowerCase()
      : String(urlOrHost).split(":")[0].toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

export function isPasswordResetEmailConfigured() {
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
  return hasResend || hasSmtp;
}

/**
 * Resolves the canonical public origin for constructing password reset URLs.
 * Prefers live request host headers over localhost env defaults on deployed/custom hosts.
 */
export function resolveAppBaseUrl(req) {
  const forwardedHost = req?.headers?.get("x-forwarded-host")?.split(",")[0]?.trim();
  const rawHost = forwardedHost || req?.headers?.get("host")?.trim();
  if (rawHost) {
    const proto =
      req?.headers?.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (isLoopbackHost(rawHost) ? "http" : "https");
    return `${proto}://${rawHost}`.replace(/\/+$/, "");
  }

  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a password reset link via SMTP (nodemailer) or Resend REST API when configured.
 * Prefers SMTP when configured so emails deliver to any recipient without Resend sandbox limits.
 */
async function sendPasswordResetEmail({ toEmail, name, resetUrl }) {
  if (process.env.USE_MOCKS === "true" && !isProductionRuntime()) {
    return { delivered: false, channel: "MOCK_SKIPPED" };
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const rawFromEmail = process.env.EMAIL_FROM?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const subject = "SatyaVote AI — Password Reset Instructions";
  const textBody = [
    `Hello ${name || "User"},`,
    "",
    "We received a request to reset the password for your SatyaVote AI account.",
    `Reset your password within ${PASSWORD_RESET_TTL_MINUTES} minutes using this link:`,
    resetUrl,
    "",
    "If you did not request this reset, you can safely ignore this message.",
  ].join("\n");
  const safeName = escapeHtml(name || "User");
  const safeUrl = escapeHtml(resetUrl);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937; line-height: 1.5;">
      <h2 style="color: #252A24; margin-bottom: 12px;">SatyaVote AI — Password Reset</h2>
      <p>Hello ${safeName},</p>
      <p>We received a request to reset the password for your SatyaVote AI account. Click the button below within ${PASSWORD_RESET_TTL_MINUTES} minutes to set a new password:</p>
      <p style="margin: 22px 0;">
        <a href="${safeUrl}" style="background-color: #788766; color: #F1F0E8; padding: 10px 18px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 12px; color: #4b5563; word-break: break-all;">Or copy and paste this link into your browser:<br />${safeUrl}</p>
      <p style="font-size: 12px; color: #6b7280;">If you did not request this reset, you can safely ignore this email.</p>
    </div>
  `;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const secure = process.env.SMTP_SECURE === "true" || port === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const smtpFrom =
        rawFromEmail && !rawFromEmail.toLowerCase().includes("onboarding@resend.dev")
          ? rawFromEmail
          : `SatyaVote AI <${smtpUser}>`;

      await transporter.sendMail({
        from: smtpFrom,
        to: toEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      return { delivered: true, channel: "SMTP" };
    } catch (smtpErr) {
      console.error("[Auth] SMTP delivery error:", smtpErr instanceof Error ? smtpErr.message : smtpErr);
      if (!resendApiKey) {
        return { delivered: false, channel: "SMTP_ERROR" };
      }
    }
  }

  if (resendApiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resendFrom = rawFromEmail || "SatyaVote AI <onboarding@resend.dev>";

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });

      if (res.ok) {
        return { delivered: true, channel: "RESEND" };
      }
      const errText = await res.text().catch(() => "");
      console.error(`[Auth] Resend email delivery failed (${res.status}): ${errText}`);
    } catch (err) {
      console.error("[Auth] Email delivery error:", err instanceof Error ? err.message : err);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    delivered: false,
    channel: smtpHost ? "SMTP_ERROR" : resendApiKey ? "RESEND_FAILED" : "NONE_CONFIGURED",
  };
}

/**
 * Validates that an account exists for the entered email (case-insensitive) and issues
 * a single-use password reset token, emailing the reset link to that account's email address.
 */
export async function requestPasswordReset({
  email,
  expectedRole = null,
  baseUrl = "http://localhost:3000",
  clientIp = "127.0.0.1",
}) {
  const normalizedEmail = String(email || "").toLowerCase().trim();
  const user = await prisma.user.findFirst({
    where: { email: { equals: normalizedEmail, mode: "insensitive" } },
    select: { id: true, email: true, name: true, role: true, status: true },
  });

  if (!user) {
    return {
      accepted: false,
      emailFound: false,
      statusBlocked: false,
      roleMismatch: false,
      reasonCode: "ACCOUNT_NOT_FOUND",
      delivered: false,
      deliveryChannel: "NONE",
      devPreviewResetUrl: null,
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      accepted: false,
      emailFound: true,
      statusBlocked: true,
      roleMismatch: false,
      reasonCode: "ACCOUNT_SUSPENDED",
      delivered: false,
      deliveryChannel: "NONE",
      devPreviewResetUrl: null,
    };
  }

  if (expectedRole && user.role !== expectedRole) {
    return {
      accepted: false,
      emailFound: true,
      statusBlocked: false,
      roleMismatch: true,
      reasonCode: "ROLE_MISMATCH",
      delivered: false,
      deliveryChannel: "NONE",
      devPreviewResetUrl: null,
    };
  }

  const { rawToken, tokenHash } = generatePasswordResetToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    // Invalidate any prior unused reset tokens for this account
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        requestedIp: clientIp,
      },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: user.id,
        event: "PASSWORD_RESET_REQUESTED",
        entity: "User",
        entityId: user.id,
        metadata: {
          ip: clientIp,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });
  });

  const resetUrl = `${baseUrl.replace(/\/+$/, "")}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const mailResult = await sendPasswordResetEmail({
    toEmail: user.email,
    name: user.name,
    resetUrl,
  });

  const allowDevPreview =
    !mailResult.delivered &&
    process.env.ALLOW_PASSWORD_RESET_PREVIEW !== "false" &&
    (!isProductionRuntime() || isLoopbackHost(baseUrl));
  if (allowDevPreview) {
    console.info(`[Auth][DEV] Password reset link generated for ${user.email}: ${resetUrl}`);
  }

  return {
    accepted: true,
    emailFound: true,
    delivered: mailResult.delivered,
    deliveryChannel: mailResult.channel,
    devPreviewResetUrl: allowDevPreview ? resetUrl : null,
  };
}

/**
 * Validates whether a raw password reset token is currently active (unexpired and unused).
 */
export async function inspectResetToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string" || rawToken.length < 16) {
    return { valid: false, reason: "Invalid or malformed password reset token." };
  }

  const tokenHash = hashPasswordResetToken(rawToken);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { email: true, role: true, status: true } },
    },
  });

  if (!record) {
    return { valid: false, reason: "Password reset link is invalid." };
  }
  if (record.user?.status && record.user.status !== "ACTIVE") {
    return { valid: false, reason: "This account is suspended and cannot reset its password." };
  }
  if (record.usedAt) {
    return { valid: false, reason: "This password reset link has already been used." };
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: "This password reset link has expired. Please request a new one." };
  }

  return {
    valid: true,
    emailHint: record.user?.email ? maskEmail(record.user.email) : null,
    expiresAt: record.expiresAt,
  };
}

function maskEmail(email = "") {
  const [local, domain] = String(email).split("@");
  if (!local || !domain) return email;
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

/**
 * Consumes a valid single-use token atomically, updates the password hash, and increments
 * tokenVersion to revoke all previously issued sessions.
 */
export async function resetPasswordWithToken({ token, newPassword, clientIp = "127.0.0.1" }) {
  const tokenHash = hashPasswordResetToken(token);
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const now = new Date();

  const outcome = await prisma.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, role: true, status: true } } },
    });

    if (!record || record.usedAt || new Date(record.expiresAt).getTime() <= now.getTime()) {
      return { valid: false, reason: "This password reset link is invalid, expired, or already used." };
    }

    if (record.user?.status && record.user.status !== "ACTIVE") {
      return { valid: false, reason: "This account is suspended and cannot reset its password." };
    }

    // Conditional update prevents concurrent token replay
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });

    if (consumed.count !== 1) {
      return { valid: false, reason: "This password reset link has already been used." };
    }

    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: now },
    });

    const updatedUser = await tx.user.update({
      where: { id: record.userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, email: true, role: true, tokenVersion: true },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: record.userId,
        event: "PASSWORD_RESET_COMPLETED",
        entity: "User",
        entityId: record.userId,
        metadata: {
          ip: clientIp,
          tokenVersion: updatedUser.tokenVersion,
        },
      },
    });

    return { valid: true, user: updatedUser };
  });

  if (!outcome.valid) {
    return {
      status: 400,
      error: { code: "INVALID_OR_EXPIRED_TOKEN", message: outcome.reason },
    };
  }

  return {
    status: 200,
    data: {
      email: outcome.user.email,
      role: outcome.user.role,
    },
  };
}

/**
 * Fetches authenticated user's profile summary without exposing passwordHash.
 */
export async function getUserProfile(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Updates display name for an authenticated SUBMITTER or REVIEWER and logs an AuditLog event.
 */
export async function updateUserProfile({ userId, name, clientIp = "127.0.0.1" }) {
  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: { name: String(name).trim() },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: userId,
        event: "PROFILE_UPDATED",
        entity: "User",
        entityId: userId,
        metadata: { ip: clientIp, updatedName: user.name },
      },
    });

    return user;
  });

  return updated;
}

/**
 * Verifies currentPassword, prevents reusing the same password, updates passwordHash,
 * and increments tokenVersion inside a database transaction.
 */
export async function changeUserPassword({
  userId,
  currentPassword,
  newPassword,
  clientIp = "127.0.0.1",
}) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, passwordHash: true },
  });

  if (!user || !user.passwordHash) {
    return {
      status: 404,
      error: { code: "USER_NOT_FOUND", message: "Account record could not be found." },
    };
  }

  const currentValid = await bcrypt.compare(String(currentPassword), user.passwordHash);
  if (!currentValid) {
    return {
      status: 400,
      error: { code: "INVALID_CURRENT_PASSWORD", message: "Current password is incorrect." },
    };
  }

  const sameAsOld = await bcrypt.compare(String(newPassword), user.passwordHash);
  if (sameAsOld) {
    return {
      status: 400,
      error: {
        code: "PASSWORD_REUSE_DISALLOWED",
        message: "New password must be different from your current password.",
      },
    };
  }

  const newHash = await bcrypt.hash(String(newPassword), 10);

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: newHash,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, email: true, role: true, tokenVersion: true },
    });

    // Mark any outstanding reset tokens as used
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: userId,
        event: "PASSWORD_CHANGED",
        entity: "User",
        entityId: userId,
        metadata: {
          ip: clientIp,
          role: user.role,
          tokenVersion: u.tokenVersion,
        },
      },
    });

    return u;
  });

  return {
    status: 200,
    data: {
      email: updated.email,
      role: updated.role,
      tokenVersion: updated.tokenVersion,
    },
  };
}

import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(80, "Name cannot exceed 80 characters."),
    email: z
      .string()
      .trim()
      .email("Please enter a valid email address.")
      .max(120, "Email address is too long."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long.")
      .max(72, "Password cannot exceed 72 characters.")
      .regex(/[A-Za-z]/, "Password must include at least one letter.")
      .regex(/[0-9]/, "Password must include at least one number."),
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmPassword === undefined || data.password === data.confirmPassword,
    {
      message: "Passwords do not match.",
      path: ["confirmPassword"],
    }
  );

/**
 * POST /api/auth/register
 * Registers a new citizen user account with strict SUBMITTER role sandboxing.
 * Privileged roles (REVIEWER) can never be self-assigned.
 */
export async function POST(req) {
  try {
    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(`register:${clientIp}`, RATE_LIMIT_POLICIES.REGISTER);

    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many registration attempts. Please try again shortly."
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Invalid registration details.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_EXISTS",
            message: "An account with this email address already exists.",
          },
        },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    // Explicitly hardcode role to SUBMITTER regardless of any client input
    const createdUser = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: normalizedEmail,
        passwordHash,
        role: "SUBMITTER",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: createdUser.id,
        event: "USER_REGISTERED",
        entity: "User",
        entityId: createdUser.id,
        metadata: {
          role: "SUBMITTER",
          ip: clientIp,
          timestamp: new Date().toISOString(),
        },
      },
    });

    return NextResponse.json(
      {
        status: "success",
        message: "Account created successfully. You can now sign in.",
        data: { user: createdUser },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error?.code === "P2002") {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_EXISTS",
            message: "An account with this email address already exists.",
          },
        },
        { status: 409 }
      );
    }
    console.error("Unhandled error in POST /api/auth/register:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to create account right now. Please try again later.",
        },
      },
      { status: 500 }
    );
  }
}

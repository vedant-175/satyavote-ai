import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import { prisma } from "@/lib/db/prisma";
import { userRoleUpdateSchema } from "@/lib/reviewer/schemas";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

export async function PATCH(req, { params }) {
  const { user, errorResponse } = await enforceRbac(["ADMIN"]);
  if (errorResponse) return errorResponse;

  const rateLimit = await checkRateLimit(`admin-role:${user.id}`, RATE_LIMIT_POLICIES.ADMIN);
  if (!rateLimit.success) {
    return buildRateLimitErrorResponse(NextResponse, rateLimit);
  }

  try {
    const { id: targetUserId } = await params;
    const body = await req.json().catch(() => ({}));

    const parsed = userRoleUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid role specified.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!targetUser) {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: `User #${targetUserId} not found.`,
          },
        },
        { status: 404 }
      );
    }

    // Safety guard: prevent demoting the only active administrator
    if (targetUser.role === "ADMIN" && parsed.data.role !== "ADMIN") {
      const adminCount = await prisma.user.count({
        where: { role: "ADMIN" },
      });
      if (adminCount <= 1) {
        return NextResponse.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Cannot demote the only remaining administrator in the platform.",
            },
          },
          { status: 403 }
        );
      }
    }

    const [updatedUser] = await prisma.$transaction([
      prisma.user.update({
        where: { id: targetUserId },
        data: {
          role: parsed.data.role,
          tokenVersion: { increment: 1 }, // Invalidate active sessions upon role change
        },
      }),
      prisma.auditLog.create({
        data: {
          actorType: "USER",
          actorId: user.id,
          event: "USER_ROLE_UPDATED",
          entity: "User",
          entityId: targetUserId,
          metadata: {
            previousRole: targetUser.role,
            newRole: parsed.data.role,
            updatedById: user.id,
          },
        },
      }),
    ]);

    return NextResponse.json({
      status: "success",
      data: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update user role.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}

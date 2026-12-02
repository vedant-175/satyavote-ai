import { prisma } from "../db/prisma.js";

/**
 * Safely promotes an existing, ACTIVE user account to ADMIN inside a transaction
 * and records an immutable AuditLog event. Never creates new accounts or handles passwords.
 */
export async function provisionInitialAdminByEmail({
  email,
  prismaClient = prisma,
  mechanism = "CLI_PROVISION",
}) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    throw new Error("INVALID_EMAIL: A valid existing account email address is required.");
  }

  return prismaClient.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: "insensitive" } },
      select: { id: true, email: true, name: true, role: true, status: true, tokenVersion: true },
    });

    if (!user) {
      throw new Error(
        `ACCOUNT_NOT_FOUND: No registered user found for '${normalizedEmail}'. Register or create the account first.`
      );
    }

    if (user.status !== "ACTIVE") {
      throw new Error(
        `ACCOUNT_SUSPENDED: Account '${user.email}' has status '${user.status}' and cannot be provisioned as ADMIN.`
      );
    }

    if (user.role === "ADMIN") {
      return {
        promoted: false,
        alreadyAdmin: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          status: user.status,
        },
      };
    }

    const updated = await tx.user.update({
      where: { id: user.id },
      data: {
        role: "ADMIN",
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        tokenVersion: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorType: "SYSTEM",
        actorId: null,
        event: "ADMIN_PROVISIONED",
        entity: "User",
        entityId: updated.id,
        metadata: {
          targetUserId: updated.id,
          targetEmail: updated.email,
          previousRole: user.role,
          newRole: "ADMIN",
          mechanism,
          tokenVersion: updated.tokenVersion,
        },
      },
    });

    return {
      promoted: true,
      alreadyAdmin: false,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        status: updated.status,
      },
    };
  });
}

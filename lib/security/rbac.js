/**
 * Server-side Role-Based Access Control (RBAC)
 * Roles: SUBMITTER, REVIEWER, ADMIN
 */
import * as React from "react";
import { prisma } from "@/lib/db/prisma";

const withRequestCache =
  typeof React.cache === "function" ? React.cache : (fn) => fn;

/**
 * Decodes the current NextAuth JWT session without performing a database round-trip.
 * Use only to start read-only queries in parallel with live RBAC verification (getCurrentUser/enforceRbac).
 */
export async function peekJwtSession() {
  try {
    const { auth } = await import("../../auth.js");
    const session = await auth();
    if (!session?.user?.id || !session?.user?.role || session?.user?.status === "SUSPENDED") {
      return null;
    }
    return session.user;
  } catch {
    return null;
  }
}

/**
 * Returns the currently authenticated user verified against live database role & tokenVersion,
 * or null if unauthenticated or revoked. Deduplicated per RSC render via React.cache.
 */
export const getCurrentUser = withRequestCache(async function getCurrentUserImpl() {
  let session = null;
  try {
    const { auth } = await import("../../auth.js");
    session = await auth();
  } catch {
    // Outside Next.js request context (e.g. direct route unit tests), session is null
    return null;
  }
  if (!session?.user?.id || !session?.user?.role) {
    return null;
  }

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        tokenVersion: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!dbUser || dbUser.status !== "ACTIVE") {
      return null;
    }

    if (
      session.user.tokenVersion !== undefined &&
      dbUser.tokenVersion !== session.user.tokenVersion
    ) {
      return null;
    }

    return {
      id: dbUser.id,
      email: dbUser.email ?? "",
      name: dbUser.name,
      role: dbUser.role,
      status: dbUser.status,
      createdAt: dbUser.createdAt,
      updatedAt: dbUser.updatedAt,
    };
  } catch {
    return null;
  }
});

/**
 * Validates that a user role matches at least one of the allowed roles.
 */
export function hasRole(userRole, allowedRoles) {
  if (!userRole) return false;
  return allowedRoles.includes(userRole);
}

/**
 * Server-side RBAC guard for Route Handlers.
 * Returns either { user, errorResponse: null } or { user: null, errorResponse: NextResponse } (401 or 403).
 */
export async function enforceRbac(allowedRoles) {
  const { NextResponse } = await import("next/server");
  const user = await getCurrentUser();

  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required to access this resource.",
          },
        },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !hasRole(user.role, allowedRoles)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: `Forbidden: role '${user.role}' lacks sufficient privileges.`,
          },
        },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}

/**
 * Server-side RBAC assertion for Server Actions & Server Components.
 * Throws an Error with code if unauthorized/forbidden.
 */
export async function requireUserWithRole(allowedRoles) {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("UNAUTHORIZED");
  }

  if (!hasRole(user.role, allowedRoles)) {
    throw new Error("FORBIDDEN");
  }

  return user;
}

/**
 * Checks whether a user object or role string represents an active ADMIN.
 */
export function isAdmin(userOrRole) {
  if (!userOrRole) return false;
  if (typeof userOrRole === "string") {
    return userOrRole === "ADMIN";
  }
  return userOrRole.role === "ADMIN" && (!userOrRole.status || userOrRole.status === "ACTIVE");
}

/**
 * Server-side RBAC assertion strictly for active ADMIN users in Server Components & actions.
 */
export async function requireAdmin() {
  return requireUserWithRole(["ADMIN"]);
}

/**
 * Server-side RBAC guard for /api/admin/* Route Handlers.
 * Validates live database role, account status, and tokenVersion.
 */
export async function enforceAdminRbac() {
  return enforceRbac(["ADMIN"]);
}

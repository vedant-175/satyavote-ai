import { NextResponse } from "next/server";
import { enforceRbac } from "@/lib/security/rbac";
import { prisma } from "@/lib/db/prisma";
import { sourceProfileInputSchema } from "@/lib/reviewer/schemas";
import {
  checkRateLimit,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

export async function GET(req) {
  const { user, errorResponse } = await enforceRbac(["ADMIN"]);
  if (errorResponse) return errorResponse;

  const rateLimit = await checkRateLimit(`admin-src:${user.id}`, RATE_LIMIT_POLICIES.ADMIN);
  if (!rateLimit.success) return buildRateLimitErrorResponse(NextResponse, rateLimit);

  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.toLowerCase().trim();
    const tier = searchParams.get("tier");

    const where = {};
    if (search) {
      where.OR = [
        { domain: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }
    if (tier && tier !== "ALL") {
      where.reputationTier = tier;
    }

    const profiles = await prisma.sourceProfile.findMany({
      where,
      orderBy: { domain: "asc" },
    });

    return NextResponse.json({
      status: "success",
      data: profiles,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch source profiles.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const { user, errorResponse } = await enforceRbac(["ADMIN"]);
  if (errorResponse) return errorResponse;

  const rateLimit = await checkRateLimit(`admin-src:${user.id}`, RATE_LIMIT_POLICIES.ADMIN);
  if (!rateLimit.success) return buildRateLimitErrorResponse(NextResponse, rateLimit);

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = sourceProfileInputSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid source profile payload.",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const { domain, reputationTier, ageDays, notes } = parsed.data;

    // Check if domain exists
    const existing = await prisma.sourceProfile.findUnique({
      where: { domain },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: {
            code: "CONFLICT",
            message: `Source profile for domain '${domain}' already exists.`,
          },
        },
        { status: 409 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const p = await tx.sourceProfile.create({
        data: {
          domain,
          reputationTier,
          ageDays: ageDays ?? null,
          notes: notes ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorType: "USER",
          actorId: user.id,
          event: "SOURCE_PROFILE_CREATED",
          entity: "SourceProfile",
          entityId: p.id,
          metadata: { domain, reputationTier, ageDays, notes },
        },
      });

      return p;
    });

    return NextResponse.json(
      { status: "success", data: created },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create source profile.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}

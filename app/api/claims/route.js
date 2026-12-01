import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";

/**
 * GET /api/claims
 * Public claims catalog with search, filtering, and database-level pagination.
 * Only reviewer-approved published claims are publicly accessible.
 */
export async function GET(req) {
  try {
    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(`claims:${clientIp}`, RATE_LIMIT_POLICIES.PUBLIC_CLAIMS);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim();
    const verdict = searchParams.get("verdict");
    const topic = searchParams.get("topic");
    const state = searchParams.get("state");
    const language = searchParams.get("language");
    const sort = searchParams.get("sort") || "recency";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));

    const where = {
      finalVerdict: { not: null },
      publishedAt: { not: null },
    };

    if (verdict && verdict !== "ALL") {
      where.finalVerdict = verdict;
    }
    if (topic && topic !== "ALL") {
      where.topic = topic;
    }
    if (state && state !== "ALL") {
      where.state = state;
    }
    if (language && language !== "ALL") {
      where.language = language;
    }
    if (search) {
      where.OR = [
        { text: { contains: search, mode: "insensitive" } },
        { originalText: { contains: search, mode: "insensitive" } },
        { finalNote: { contains: search, mode: "insensitive" } },
        {
          evidence: {
            some: {
              OR: [
                { sourceName: { contains: search, mode: "insensitive" } },
                { title: { contains: search, mode: "insensitive" } },
                { snippet: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    let orderBy = { publishedAt: "desc" };
    if (sort === "viral") {
      orderBy = { repeatCount: "desc" };
    } else if (sort === "oldest") {
      orderBy = { publishedAt: "asc" };
    }

    const [total, claims] = await Promise.all([
      prisma.claim.count({ where }),
      prisma.claim.findMany({
        where,
        select: {
          id: true,
          text: true,
          originalText: true,
          language: true,
          checkable: true,
          aiVerdict: true,
          aiConfidence: true,
          finalVerdict: true,
          finalNote: true,
          publishedAt: true,
          usedEvidenceIds: true,
          repeatCount: true,
          topic: true,
          state: true,
          createdAt: true,
          submission: {
            select: { id: true, type: true, url: true, createdAt: true },
          },
          evidence: {
            select: {
              id: true,
              kind: true,
              sourceName: true,
              url: true,
              canonicalUrl: true,
              actualHostname: true,
              publisher: true,
              title: true,
              snippet: true,
              exactPassage: true,
              stance: true,
              retrievedAt: true,
              publicationTimestamp: true,
              contentHash: true,
              retrievalStatus: true,
              sourceAuthority: true,
            },
            orderBy: { createdAt: "asc" },
          },
          reviewedBy: {
            select: { name: true, role: true },
          },
          _count: {
            select: { supports: true },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const enrichedClaims = claims.map(({ _count, ...rest }) => ({
      ...rest,
      supportCount: _count?.supports ?? 0,
    }));

    return NextResponse.json({
      status: "success",
      data: {
        claims: enrichedClaims,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load public claims catalog.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}

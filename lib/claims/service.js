import { prisma } from "@/lib/db/prisma";

/**
 * Fetches publicly visible, reviewer-approved claims with search, filter, sort, and pagination.
 */
export async function getPublicClaims({
  search = "",
  verdict = "ALL",
  topic = "ALL",
  state = "ALL",
  language = "ALL",
  sort = "recency",
  page = 1,
  limit = 20,
  summary = false,
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const trimmedSearch = typeof search === "string" ? search.trim() : "";

  const where = {
    finalVerdict: { not: null },
    publishedAt: { not: null },
  };

  if (verdict && verdict !== "ALL") {
    let mappedVerdict = verdict;
    if (verdict === "True" || verdict === "TRUE") mappedVerdict = "SUPPORTED";
    else if (verdict === "False" || verdict === "FALSE") mappedVerdict = "CONTRADICTED";
    else if (verdict.toUpperCase() === "MISLEADING") mappedVerdict = "MISLEADING";
    else if (verdict.toUpperCase() === "UNVERIFIED") mappedVerdict = "UNVERIFIED";
    where.finalVerdict = mappedVerdict;
  }

  if (topic && topic !== "ALL") where.topic = topic;
  if (state && state !== "ALL") where.state = state;
  if (language && language !== "ALL") where.language = language;

  if (trimmedSearch) {
    where.OR = [
      { text: { contains: trimmedSearch } },
      { originalText: { contains: trimmedSearch } },
      { finalNote: { contains: trimmedSearch } },
      {
        evidence: {
          some: {
            OR: [
              { sourceName: { contains: trimmedSearch } },
              { title: { contains: trimmedSearch } },
              { snippet: { contains: trimmedSearch } },
            ],
          },
        },
      },
    ];
  }

  let orderBy = { publishedAt: "desc" };
  if (sort === "viral") orderBy = { repeatCount: "desc" };
  else if (sort === "oldest") orderBy = { publishedAt: "asc" };

  const queryOptions = summary
    ? {
        where,
        select: {
          id: true,
          text: true,
          finalVerdict: true,
          finalNote: true,
          publishedAt: true,
        },
        orderBy,
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }
    : {
        where,
        include: {
          submission: {
            select: { id: true, type: true, url: true, createdAt: true },
          },
          evidence: {
            orderBy: { createdAt: "asc" },
          },
          reviewedBy: {
            select: { name: true, role: true },
          },
        },
        orderBy,
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      };

  const [total, claims] = await Promise.all([
    prisma.claim.count({ where }),
    prisma.claim.findMany(queryOptions),
  ]);

  return {
    claims,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

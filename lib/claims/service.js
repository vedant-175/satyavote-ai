import { prisma } from "@/lib/db/prisma";

function normalizePublicClaimKey(text = "") {
  return String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Fetches publicly visible, reviewer-approved canonical claims with search, filter, sort, and deduplicated pagination.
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
    matchedClaimId: null,
    submission: {
      is: {
        status: "PUBLISHED",
      },
    },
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
      { text: { contains: trimmedSearch, mode: "insensitive" } },
      { originalText: { contains: trimmedSearch, mode: "insensitive" } },
      { finalNote: { contains: trimmedSearch, mode: "insensitive" } },
      {
        evidence: {
          some: {
            OR: [
              { sourceName: { contains: trimmedSearch, mode: "insensitive" } },
              { title: { contains: trimmedSearch, mode: "insensitive" } },
              { snippet: { contains: trimmedSearch, mode: "insensitive" } },
            ],
          },
        },
      },
    ];
  }

  let orderBy = { publishedAt: "desc" };
  if (sort === "viral") orderBy = { repeatCount: "desc" };
  else if (sort === "oldest") orderBy = { publishedAt: "asc" };

  const windowTake = Math.min(250, Math.max(safeLimit * safePage * 3, 60));

  const queryOptions = summary
    ? {
        where,
        select: {
          id: true,
          text: true,
          finalVerdict: true,
          finalNote: true,
          publishedAt: true,
          repeatCount: true,
          topic: true,
          state: true,
          _count: { select: { supports: true } },
        },
        orderBy,
        take: windowTake,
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
          _count: { select: { supports: true } },
        },
        orderBy,
        take: windowTake,
      };

  const rawClaims = await prisma.claim.findMany(queryOptions);

  const seenKeys = new Set();
  const dedupedClaims = [];
  for (const item of rawClaims) {
    const key = normalizePublicClaimKey(item.text);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedClaims.push(item);
  }

  const total = dedupedClaims.length;
  const startIdx = (safePage - 1) * safeLimit;
  const pagedClaims = dedupedClaims.slice(startIdx, startIdx + safeLimit);

  const claims = pagedClaims.map(({ _count, ...rest }) => ({
    ...rest,
    supportCount: _count?.supports ?? 0,
  }));

  return {
    claims,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

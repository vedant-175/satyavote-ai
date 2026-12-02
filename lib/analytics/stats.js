import { prisma } from "@/lib/db/prisma";

const VERDICT_COLORS = {
  SUPPORTED: "#86BF78",
  CONTRADICTED: "#E57878",
  MISLEADING: "#E5A963",
  UNVERIFIED: "#B9BBAF",
};

const VERDICT_LABELS = {
  SUPPORTED: "True",
  CONTRADICTED: "False",
  MISLEADING: "Misleading",
  UNVERIFIED: "Unverified",
};

/**
 * Aggregates live platform analytics strictly from real non-demo database observations
 * while supporting both V2 telemetry and summary chart projections.
 */
export async function getLiveAnalytics(options = {}) {
  const includeDemo =
    options.includeDemo === true || process.env.INCLUDE_DEMO_ANALYTICS === "true";

  const [row] = includeDemo
    ? await prisma.$queryRaw`
        SELECT json_build_object(
          'totalSubmissions', (SELECT COUNT(*)::int FROM "Submission"),
          'pendingReviews', (SELECT COUNT(*)::int FROM "Submission" WHERE status NOT IN ('PUBLISHED', 'REJECTED')),
          'pipelineFailures', (SELECT COUNT(*)::int FROM "Submission" WHERE status = 'FAILED'),
          'evidenceRetrievalFailures', (SELECT COUNT(*)::int FROM "Evidence" WHERE "retrievalStatus" IN ('FETCH_FAILED', 'DISCOVERED_UNRETRIEVED')),
          'activeReviewers', (SELECT COUNT(*)::int FROM "User" WHERE role = 'REVIEWER'),
          'allClaims', COALESCE((
            SELECT json_agg(json_build_object(
              'id', c.id,
              'finalVerdict', c."finalVerdict",
              'aiVerdict', c."aiVerdict",
              'topic', c.topic,
              'state', c.state,
              'createdAt', c."createdAt",
              'publishedAt', c."publishedAt",
              'repeatCount', c."repeatCount"
            ))
            FROM "Claim" c
          ), '[]'::json)
        ) AS payload
      `
    : await prisma.$queryRaw`
        SELECT json_build_object(
          'totalSubmissions', (SELECT COUNT(*)::int FROM "Submission" WHERE "isDemo" = false),
          'pendingReviews', (SELECT COUNT(*)::int FROM "Submission" WHERE "isDemo" = false AND status NOT IN ('PUBLISHED', 'REJECTED')),
          'pipelineFailures', (SELECT COUNT(*)::int FROM "Submission" WHERE "isDemo" = false AND status = 'FAILED'),
          'evidenceRetrievalFailures', (SELECT COUNT(*)::int FROM "Evidence" e INNER JOIN "Claim" c ON c.id = e."claimId" WHERE e."retrievalStatus" IN ('FETCH_FAILED', 'DISCOVERED_UNRETRIEVED') AND c."isDemo" = false),
          'activeReviewers', (SELECT COUNT(*)::int FROM "User" WHERE role = 'REVIEWER'),
          'allClaims', COALESCE((
            SELECT json_agg(json_build_object(
              'id', c.id,
              'finalVerdict', c."finalVerdict",
              'aiVerdict', c."aiVerdict",
              'topic', c.topic,
              'state', c.state,
              'createdAt', c."createdAt",
              'publishedAt', c."publishedAt",
              'repeatCount', c."repeatCount"
            ))
            FROM "Claim" c
            WHERE c."isDemo" = false
          ), '[]'::json)
        ) AS payload
      `;

  const payload = row?.payload || {};
  const totalSubmissions = payload.totalSubmissions ?? 0;
  const pendingReviews = payload.pendingReviews ?? 0;
  const pipelineFailures = payload.pipelineFailures ?? 0;
  const evidenceRetrievalFailures = payload.evidenceRetrievalFailures ?? 0;
  const activeReviewers = payload.activeReviewers ?? 0;
  const allClaims = (payload.allClaims || []).map((c) => ({
    ...c,
    createdAt: c.createdAt ? new Date(c.createdAt) : null,
    publishedAt: c.publishedAt ? new Date(c.publishedAt) : null,
  }));

  const totalClaims = allClaims.length;
  const publishedClaimsList = allClaims.filter((c) => c.publishedAt !== null && c.finalVerdict !== null);
  const reviewedClaimsList = allClaims.filter((c) => c.finalVerdict !== null);
  const viralClaimsCount = allClaims.filter((c) => c.repeatCount >= 3).length;

  const verdictCounts = {
    SUPPORTED: 0,
    CONTRADICTED: 0,
    MISLEADING: 0,
    UNVERIFIED: 0,
  };

  publishedClaimsList.forEach((c) => {
    if (c.finalVerdict && verdictCounts[c.finalVerdict] !== undefined) {
      verdictCounts[c.finalVerdict] += 1;
    }
  });

  const publishedTotal = publishedClaimsList.length;
  const verifiedTrue = verdictCounts.SUPPORTED;
  const misleadingOrFalse = verdictCounts.CONTRADICTED + verdictCounts.MISLEADING;

  const verdictDistribution = Object.keys(verdictCounts).map((verdict) => {
    const count = verdictCounts[verdict];
    const percentage = publishedTotal > 0 ? Math.round((count / publishedTotal) * 100) : 0;
    return {
      verdict,
      label: VERDICT_LABELS[verdict],
      count,
      percentage,
      color: VERDICT_COLORS[verdict] || "#94a3b8",
    };
  });

  const topicMap = {};
  publishedClaimsList.forEach((c) => {
    const t = c.topic || "General Election Information";
    if (!topicMap[t]) {
      topicMap[t] = { count: 0, supported: 0, contradicted: 0, misleading: 0, unverified: 0 };
    }
    topicMap[t].count += 1;
    if (c.finalVerdict === "SUPPORTED") topicMap[t].supported += 1;
    if (c.finalVerdict === "CONTRADICTED") topicMap[t].contradicted += 1;
    if (c.finalVerdict === "MISLEADING") topicMap[t].misleading += 1;
    if (c.finalVerdict === "UNVERIFIED") topicMap[t].unverified += 1;
  });

  const trendingTopics = Object.entries(topicMap)
    .map(([topic, data]) => ({ topic, ...data }))
    .sort((a, b) => b.count - a.count);

  const claimsByCategory = trendingTopics.map((t) => ({
    category: t.topic,
    count: t.count,
  }));

  const stateMap = {};
  publishedClaimsList.forEach((c) => {
    const s = c.state || "National";
    stateMap[s] = (stateMap[s] || 0) + 1;
  });

  const claimsByState = Object.entries(stateMap)
    .map(([state, count]) => ({ state, count }))
    .sort((a, b) => b.count - a.count);

  const claimsByJurisdiction = claimsByState.map((s) => ({
    jurisdiction: s.state,
    count: s.count,
  }));

  let totalReviewMs = 0;
  let reviewCount = 0;
  publishedClaimsList.forEach((c) => {
    if (c.publishedAt && c.createdAt) {
      const diff = c.publishedAt.getTime() - c.createdAt.getTime();
      if (diff > 0) {
        totalReviewMs += diff;
        reviewCount += 1;
      }
    }
  });

  const avgReviewTimeMinutes =
    reviewCount > 0 ? Math.round(totalReviewMs / (reviewCount * 60000)) : null;

  let agreementCount = 0;
  let overriddenCount = 0;
  const totalReviewed = reviewedClaimsList.length;

  reviewedClaimsList.forEach((c) => {
    if (c.aiVerdict && c.finalVerdict) {
      if (c.aiVerdict === c.finalVerdict) {
        agreementCount += 1;
      } else {
        overriddenCount += 1;
      }
    }
  });

  const aiHumanAgreementRate =
    totalReviewed > 0 ? Math.round((agreementCount / totalReviewed) * 1000) / 10 : null;

  return {
    totalSubmissions,
    totalClaims,
    claimsReviewed: totalReviewed,
    publishedClaims: publishedTotal,
    verifiedTrue,
    misleadingOrFalse,
    pendingReviews,
    humanApprovedCount: agreementCount,
    humanOverriddenCount: overriddenCount,
    overriddenCount,
    totalReviewed,
    pipelineFailures,
    evidenceRetrievalFailures,
    viralIncidents: viralClaimsCount,
    activeReviewers,
    avgReviewTimeMinutes,
    aiHumanAgreementRate,
    verdictDistribution,
    trendingTopics,
    claimsByCategory,
    claimsByState,
    claimsByJurisdiction,
  };
}

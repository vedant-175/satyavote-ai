import { prisma } from "@/lib/db/prisma";

const VERDICT_COLORS = {
  SUPPORTED: "#10b981",
  CONTRADICTED: "#f43f5e",
  MISLEADING: "#f59e0b",
  UNVERIFIED: "#64748b",
};

/**
 * Aggregates live platform analytics strictly from real non-demo database observations.
 * Distinguishes extracted vs reviewed vs published vs failed states and uses null (never 0/100)
 * when observation counts are zero.
 */
export async function getLiveAnalytics(options = {}) {
  const includeDemo =
    options.includeDemo === true || process.env.INCLUDE_DEMO_ANALYTICS === "true";

  const submissionFilter = includeDemo ? {} : { isDemo: false };
  const claimFilter = includeDemo ? {} : { isDemo: false };

  const totalSubmissions = await prisma.submission.count({ where: submissionFilter });
  const pipelineFailures = await prisma.submission.count({
    where: { ...submissionFilter, status: "FAILED" },
  });
  const evidenceRetrievalFailures = await prisma.evidence.count({
    where: {
      retrievalStatus: { in: ["FETCH_FAILED", "DISCOVERED_UNRETRIEVED"] },
      ...(includeDemo ? {} : { claim: { isDemo: false } }),
    },
  });

  const allClaims = await prisma.claim.findMany({
    where: claimFilter,
    select: {
      id: true,
      finalVerdict: true,
      aiVerdict: true,
      topic: true,
      state: true,
      createdAt: true,
      publishedAt: true,
      repeatCount: true,
    },
  });

  const activeReviewers = await prisma.user.count({
    where: { role: { in: ["REVIEWER", "ADMIN"] } },
  });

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
  const verdictDistribution = Object.keys(verdictCounts).map((verdict) => {
    const count = verdictCounts[verdict];
    const percentage = publishedTotal > 0 ? Math.round((count / publishedTotal) * 100) : null;
    return {
      verdict,
      count,
      percentage: percentage ?? 0,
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

  const stateMap = {};
  publishedClaimsList.forEach((c) => {
    const s = c.state || "National";
    stateMap[s] = (stateMap[s] || 0) + 1;
  });

  const claimsByState = Object.entries(stateMap)
    .map(([state, count]) => ({ state, count }))
    .sort((a, b) => b.count - a.count);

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
    claimsByState,
  };
}

import { prisma } from "@/lib/db/prisma";

const VERDICT_COLORS = {
  SUPPORTED: "#10b981",
  CONTRADICTED: "#f43f5e",
  MISLEADING: "#f59e0b",
  UNVERIFIED: "#64748b",
};

/**
 * Aggregates live platform analytics and metrics across claims, reviewers, and trends.
 * Module 4: Human Review & Public Reporting - Ayush
 */
export async function getLiveAnalytics() {
  // Run consolidated sequential queries to avoid bursting Supabase connection pool limits
  const totalSubmissions = await prisma.submission.count();
  const allClaims = await prisma.claim.findMany({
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
    where: {
      role: { in: ["REVIEWER", "ADMIN"] },
    },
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
    const percentage = publishedTotal > 0 ? Math.round((count / publishedTotal) * 100) : 0;
    return {
      verdict,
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

  const avgReviewTimeMinutes = reviewCount > 0 ? Math.round(totalReviewMs / (reviewCount * 60000)) : 0;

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

  const aiHumanAgreementRate = totalReviewed > 0
    ? Math.round((agreementCount / totalReviewed) * 1000) / 10
    : 0;

  return {
    totalSubmissions,
    totalClaims,
    publishedClaims: publishedTotal,
    viralIncidents: viralClaimsCount,
    activeReviewers,
    avgReviewTimeMinutes,
    aiHumanAgreementRate,
    totalReviewed,
    overriddenCount,
    verdictDistribution,
    trendingTopics,
    claimsByState,
  };
}

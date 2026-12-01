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
 * Aggregates live platform analytics directly from database records.
 */

export async function getLiveAnalytics() {
  const [publishedClaimsList, pendingReviews] = await Promise.all([
    prisma.claim.findMany({
      where: {
        publishedAt: { not: null },
        finalVerdict: { not: null },
      },
      select: {
        finalVerdict: true,
        topic: true,
        state: true,
      },
    }),
    prisma.submission.count({
      where: {
        status: {
          notIn: ["PUBLISHED", "REJECTED"],
        },
      },
    }),
  ]);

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

  const publishedClaims = publishedClaimsList.length;
  const verifiedTrue = verdictCounts.SUPPORTED;
  const misleadingOrFalse = verdictCounts.CONTRADICTED + verdictCounts.MISLEADING;

  const verdictDistribution = Object.keys(verdictCounts).map((verdict) => ({
    verdict,
    label: VERDICT_LABELS[verdict],
    count: verdictCounts[verdict],
    color: VERDICT_COLORS[verdict],
  }));

  const topicMap = {};
  publishedClaimsList.forEach((c) => {
    const category = c.topic || "General Election Information";
    topicMap[category] = (topicMap[category] || 0) + 1;
  });

  const claimsByCategory = Object.entries(topicMap)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const stateMap = {};
  publishedClaimsList.forEach((c) => {
    const jurisdiction = c.state || "National";
    stateMap[jurisdiction] = (stateMap[jurisdiction] || 0) + 1;
  });

  const claimsByJurisdiction = Object.entries(stateMap)
    .map(([jurisdiction, count]) => ({ jurisdiction, count }))
    .sort((a, b) => b.count - a.count);

  return {
    publishedClaims,
    verifiedTrue,
    misleadingOrFalse,
    pendingReviews,
    verdictDistribution,
    claimsByCategory,
    claimsByJurisdiction,
  };
}

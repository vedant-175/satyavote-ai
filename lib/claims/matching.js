import { prisma } from "@/lib/db/prisma";
import { cosineSimilarity, isSemanticEmbeddingEnabled } from "@/lib/ai/provider";

export const DEFAULT_SIMILARITY_THRESHOLD = 0.65;
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.90;
const MAX_VERDICT_REUSE_AGE_DAYS = 180;

/**
 * Classifies an election claim into structured topics and geographical state jurisdiction.
 */
export function classifyClaimTopicAndState(text) {
  const lower = (text || "").toLowerCase();

  let topic = "General Election Information";
  if (/evm|electronic voting|vvpat|voting machine|tamper|hack|battery/.test(lower)) {
    topic = "EVM & Voting Technology";
  } else if (/voter id|epic|aadhaar|identity|document|form 6|voter slip|electoral roll/.test(lower)) {
    topic = "Voter Identification & Rolls";
  } else if (/model code|mcc|bribe|liquor|cash distribution|freebie|hate speech|rally|campaign/.test(lower)) {
    topic = "Model Code of Conduct";
  } else if (/timing|hours|booth|queue|polling station|turnout|holiday|phase|dry day/.test(lower)) {
    topic = "Polling Operations & Schedule";
  } else if (/result|counting|postal ballot|margin|exit poll/.test(lower)) {
    topic = "Counting & Results";
  }

  let state = "National";
  const stateKeywords = {
    "Maharashtra": /maharashtra|mumbai|pune|nagpur|thane/,
    "Uttar Pradesh": /uttar pradesh|\bup\b|lucknow|varanasi|ayodhya|kanpur/,
    "Punjab": /punjab|amritsar|ludhiana|jalandhar|chandigarh/,
    "West Bengal": /west bengal|kolkata|bengal/,
    "Delhi": /delhi|ncr|new delhi/,
    "Bihar": /bihar|patna|gaya/,
    "Karnataka": /karnataka|bengaluru|bangalore|mysuru/,
    "Tamil Nadu": /tamil nadu|chennai|coimbatore/,
    "Rajasthan": /rajasthan|jaipur|jodhpur/,
    "Gujarat": /gujarat|ahmedabad|surat/,
    "Kerala": /kerala|kochi|thiruvananthapuram/,
  };

  for (const [st, regex] of Object.entries(stateKeywords)) {
    if (regex.test(lower)) {
      state = st;
      break;
    }
  }

  return { topic, state };
}

/**
 * Searches published, reviewer-approved claims for semantic duplicates above the cosine threshold,
 * checking evidence presence, freshness window, topic, and state jurisdiction compatibility.
 */
export async function findSimilarPublishedClaim(
  embedding,
  threshold,
  excludeClaimId,
  claimContext = {}
) {
  if (!embedding || embedding.length === 0) {
    return { matchFound: false, matchedClaim: null, similarityScore: 0 };
  }

  const effectiveThreshold =
    threshold ?? (isSemanticEmbeddingEnabled() ? SEMANTIC_SIMILARITY_THRESHOLD : DEFAULT_SIMILARITY_THRESHOLD);

  const freshnessCutoff = new Date(Date.now() - MAX_VERDICT_REUSE_AGE_DAYS * 24 * 60 * 60 * 1000);

  const publishedClaims = await prisma.claim.findMany({
    where: {
      finalVerdict: { in: ["SUPPORTED", "CONTRADICTED", "MISLEADING"] },
      publishedAt: { not: null, gte: freshnessCutoff },
      ...(excludeClaimId ? { id: { not: excludeClaimId } } : {}),
    },
    include: {
      evidence: true,
    },
    orderBy: { publishedAt: "desc" },
    take: 100,
  });

  let bestMatch = null;
  let highestScore = 0;

  for (const candidate of publishedClaims) {
    if (!candidate.embedding || candidate.embedding.length !== embedding.length) continue;
    // Never automatically reuse a verdict that lacks stored evidence citations
    if (!candidate.evidence || candidate.evidence.length === 0) continue;

    // Respect distinct state/topic boundaries so e.g. Maharashtra polling rules don't match Punjab rules
    if (
      claimContext.state &&
      claimContext.state !== "National" &&
      candidate.state &&
      candidate.state !== "National" &&
      claimContext.state !== candidate.state
    ) {
      continue;
    }

    if (
      claimContext.topic &&
      claimContext.topic !== "General Election Information" &&
      candidate.topic &&
      candidate.topic !== "General Election Information" &&
      claimContext.topic !== candidate.topic
    ) {
      continue;
    }

    const score = cosineSimilarity(embedding, candidate.embedding);
    if (score > highestScore) {
      highestScore = score;
      if (score >= effectiveThreshold) {
        bestMatch = candidate;
      }
    }
  }

  return {
    matchFound: bestMatch !== null,
    matchedClaim: bestMatch,
    similarityScore: Number(highestScore.toFixed(4)),
  };
}

/**
 * Increments repeat submission count on a viral claim and writes an immutable audit record.
 */
export async function registerClaimRecurrence(
  canonicalClaimId,
  newSubmissionId,
  similarityScore
) {
  const updated = await prisma.claim.update({
    where: { id: canonicalClaimId },
    data: {
      repeatCount: { increment: 1 },
    },
    select: { id: true, repeatCount: true, text: true, finalVerdict: true },
  });

  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      event: "CLAIM_RECIRCULATION_DETECTED",
      entity: "Claim",
      entityId: canonicalClaimId,
      metadata: {
        newSubmissionId,
        repeatCount: updated.repeatCount,
        similarityScore,
        isViral: updated.repeatCount >= 3,
        verdict: updated.finalVerdict,
      },
    },
  });

  return updated.repeatCount;
}

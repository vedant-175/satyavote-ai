import { prisma } from "@/lib/db/prisma";
import {
  cosineSimilarity,
  generateEmbedding,
  isSemanticEmbeddingEnabled,
  NEURAL_EMBEDDING_MODEL,
  MOCK_EMBEDDING_MODEL,
} from "@/lib/ai/provider";
import { isMockModeAllowed } from "@/lib/security/env";
import {
  CITY_TO_STATE,
  computeEffectivePolarity,
  extractDates,
  extractElectionTypes,
  extractJurisdictions,
  extractMetricQuantities,
  extractPhases,
  extractProperNames,
  extractQuantities,
  extractYears,
  tokenizeSignificantWords,
} from "@/lib/evidence/assess";

export const DEFAULT_SIMILARITY_THRESHOLD = 0.65;
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.90;
export const HIGH_CONFIDENCE_DUPLICATE_THRESHOLD = 0.80;
export const POSSIBLE_DUPLICATE_THRESHOLD = 0.52;
const MAX_VERDICT_REUSE_AGE_DAYS = 180;

const ANTONYM_GROUPS = [
  ["won", "win", "wins", "winning", "victory", "victorious", "elected", "triumphed"],
  ["lost", "lose", "loses", "losing", "defeat", "defeated"],
  null,
  ["cancelled", "canceled", "cancel", "postponed", "postpone", "suspended", "halted", "adjourned"],
  ["resumed", "proceeding", "continuing", "unchanged", "confirmed"],
  null,
  ["banned", "barred", "prohibited", "forbidden", "illegal", "unlawful", "ineligible"],
  ["permitted", "allowed", "legal", "lawful", "eligible", "valid"],
  null,
  ["increased", "rose", "jumped", "surged", "higher"],
  ["decreased", "fell", "dropped", "declined", "lower"],
  null,
  ["hacked", "rigged", "tampered", "compromised", "manipulated"],
  ["unhackable", "tamperproof", "secure", "unaffected", "verified"],
];

function buildAntonymPairs() {
  const pairs = [];
  for (let i = 0; i < ANTONYM_GROUPS.length; i += 3) {
    const a = ANTONYM_GROUPS[i];
    const b = ANTONYM_GROUPS[i + 1];
    if (Array.isArray(a) && Array.isArray(b)) {
      pairs.push([new Set(a), new Set(b)]);
    }
  }
  return pairs;
}

const ANTONYM_SETS = buildAntonymPairs();

/**
 * Strips superficial social-media prefixes and normalizes formatting for proposition matching
 * while preserving entities, dates, numbers, locations, and negations intact.
 */
export function normalizeClaimProposition(text = "") {
  let clean = String(text || "").replace(/\s+/g, " ").trim();
  const prefixRe =
    /^(?:viral\s+(?:video|post|claim|message|tweet|audio|clip|image)\s*(?:claims?\s*(?:that)?|says?\s*(?:that)?|shows?\s*(?:that)?)?:?\s*|breaking\s*(?:news)?\s*:\s*|forwarded\s+as\s+received\s*:\s*|fact[\s-]*check\s*:\s*|urgent\s*alert\s*:\s*|share\s+this\s*:\s*|confirmed\s*:\s*)/i;

  for (let i = 0; i < 3; i++) {
    const next = clean.replace(prefixRe, "").trim();
    if (next === clean) break;
    clean = next;
  }

  return clean
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function expandLocationSet(locations = []) {
  const expanded = new Set();
  for (const loc of locations) {
    if (!loc || loc === "india") continue;
    expanded.add(loc);
    if (CITY_TO_STATE[loc]) {
      expanded.add(CITY_TO_STATE[loc]);
    }
  }
  return expanded;
}

function extractExplicitLabelEntities(text = "") {
  return Array.from(
    new Set(
      (
        String(text || "").match(
          /\b(?:candidate|party|ward|booth|constituency)\s+[A-Z0-9]+\b/gi
        ) || []
      ).map((m) => m.toLowerCase().trim())
    )
  );
}

function checkContradictoryAntonyms(textA = "", textB = "") {
  const wordsA = new Set(String(textA || "").toLowerCase().match(/\b[a-z0-9-]+\b/g) || []);
  const wordsB = new Set(String(textB || "").toLowerCase().match(/\b[a-z0-9-]+\b/g) || []);

  for (const [sideA, sideB] of ANTONYM_SETS) {
    const aHasSide1 = Array.from(sideA).some((w) => wordsA.has(w));
    const aHasSide2 = Array.from(sideB).some((w) => wordsA.has(w));
    const bHasSide1 = Array.from(sideA).some((w) => wordsB.has(w));
    const bHasSide2 = Array.from(sideB).some((w) => wordsB.has(w));

    if ((aHasSide1 && !aHasSide2 && bHasSide2 && !bHasSide1) || (aHasSide2 && !aHasSide1 && bHasSide1 && !bHasSide2)) {
      return true;
    }
  }
  return false;
}

/**
 * Compares two factual claim propositions across polarity, antonyms, years, dates, phases,
 * election types, candidate/proper names, jurisdictions, unit-aware quantities, and action tokens.
 */
export function evaluateClaimPropositionPair(incomingText = "", candidateText = "", options = {}) {
  const normA = normalizeClaimProposition(incomingText);
  const normB = normalizeClaimProposition(candidateText);

  // 1. Polarity & Contradiction safeguard
  const polA = computeEffectivePolarity(normA);
  const polB = computeEffectivePolarity(normB);
  if (polA.polarity !== polB.polarity) {
    return {
      compatible: false,
      contradictionDetected: true,
      conflictReason: "CONTRADICTORY_POLARITY",
      reason: "Claims have opposite negation/factual polarity.",
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  if (checkContradictoryAntonyms(normA, normB)) {
    return {
      compatible: false,
      contradictionDetected: true,
      conflictReason: "CONTRADICTORY_OUTCOME",
      reason: "Claims assert opposing outcomes or contradictory actions.",
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 2. Election year safeguard
  const yearsA = extractYears(normA);
  const yearsB = extractYears(normB);
  if (yearsA.length > 0 && yearsB.length > 0 && !yearsA.some((y) => yearsB.includes(y))) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_ELECTION_YEAR",
      reason: `Election years differ (${yearsA.join(", ")} vs ${yearsB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 3. Date safeguard
  const datesA = extractDates(normA);
  const datesB = extractDates(normB);
  if (datesA.length > 0 && datesB.length > 0 && !datesA.some((d) => datesB.includes(d))) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_DATE",
      reason: `Event dates differ (${datesA.join(", ")} vs ${datesB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 4. Phase & election level safeguard
  const phasesA = extractPhases(normA);
  const phasesB = extractPhases(normB);
  if (phasesA.length > 0 && phasesB.length > 0 && !phasesA.some((p) => phasesB.includes(p))) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_PHASE",
      reason: `Election phases differ (${phasesA.join(", ")} vs ${phasesB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  const typesA = extractElectionTypes(normA);
  const typesB = extractElectionTypes(normB);
  if (typesA.length > 0 && typesB.length > 0 && !typesA.some((t) => typesB.includes(t))) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_ELECTION_TYPE",
      reason: `Election body types differ (${typesA.join(", ")} vs ${typesB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 5. Proper names / Candidate identifiers safeguard
  const namesA = extractProperNames(normA);
  const namesB = extractProperNames(normB);
  if (
    namesA.length > 0 &&
    namesB.length > 0 &&
    !namesA.some((n) => namesB.some((nb) => nb.toLowerCase() === n.toLowerCase()))
  ) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_CANDIDATE_OR_NAME",
      reason: `Named persons/entities differ (${namesA.join(", ")} vs ${namesB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  const labelsA = extractExplicitLabelEntities(normA);
  const labelsB = extractExplicitLabelEntities(normB);
  if (labelsA.length > 0 && labelsB.length > 0 && !labelsA.some((l) => labelsB.includes(l))) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_CANDIDATE_OR_WARD",
      reason: `Explicit candidate/ward labels differ (${labelsA.join(", ")} vs ${labelsB.join(", ")}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 6. Jurisdiction / Constituency / State boundary safeguard
  const rawPlacesA = extractJurisdictions(normA).filter((p) => p !== "india");
  const rawPlacesB = extractJurisdictions(normB).filter((p) => p !== "india");
  if (rawPlacesA.length > 0 && rawPlacesB.length > 0) {
    // Reject distinct specific cities in the same state (e.g. Mumbai vs Pune, Lucknow vs Kanpur)
    const expA = expandLocationSet(rawPlacesA);
    const expB = expandLocationSet(rawPlacesB);
    const directOverlap = rawPlacesA.some((p) => rawPlacesB.includes(p));
    const oneIsStateLevel = rawPlacesA.some((p) => !CITY_TO_STATE[p]) || rawPlacesB.some((p) => !CITY_TO_STATE[p]);
    const stateLevelMatch = Array.from(expA).some((p) => expB.has(p));

    if (!directOverlap && (!oneIsStateLevel || !stateLevelMatch)) {
      return {
        compatible: false,
        contradictionDetected: false,
        conflictReason: "DIFFERENT_CONSTITUENCY_OR_STATE",
        reason: `Locations differ (${rawPlacesA.join(", ")} vs ${rawPlacesB.join(", ")}).`,
        lexicalSimilarity: 0,
        nonEntityOverlap: 0,
      };
    }
  } else if (
    options.incomingState &&
    options.incomingState !== "National" &&
    options.candidateState &&
    options.candidateState !== "National" &&
    options.incomingState !== options.candidateState
  ) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "DIFFERENT_STATE_CONTEXT",
      reason: `State context differs (${options.incomingState} vs ${options.candidateState}).`,
      lexicalSimilarity: 0,
      nonEntityOverlap: 0,
    };
  }

  // 7. Numerical / percentage / unit-aware quantity safeguard
  const metricsA = extractMetricQuantities(normA);
  const metricsB = extractMetricQuantities(normB);
  if (metricsA.length > 0 && metricsB.length > 0) {
    const pairs = [];
    for (const ma of metricsA) {
      const sameUnit = metricsB.filter(
        (mb) => mb.unitGroup === ma.unitGroup || ma.unitGroup === "generic" || mb.unitGroup === "generic"
      );
      if (sameUnit.length > 0) {
        pairs.push(sameUnit.some((mb) => mb.value === ma.value));
      }
    }
    if (pairs.length > 0 && pairs.every((matched) => !matched)) {
      return {
        compatible: false,
        contradictionDetected: false,
        conflictReason: "DIFFERENT_QUANTITY",
        reason: "Numerical values or percentages differ between claims.",
        lexicalSimilarity: 0,
        nonEntityOverlap: 0,
      };
    }
  }

  // 8. Lexical & action/predicate similarity (must share proposition action, not just entity/title nouns)
  const exactNormalizedMatch = normA.toLowerCase() === normB.toLowerCase();
  const tokensA = Array.from(new Set(tokenizeSignificantWords(normA)));
  const tokensB = Array.from(new Set(tokenizeSignificantWords(normB)));
  const setB = new Set(tokensB);

  const entityWords = new Set(
    [...namesA, ...namesB, ...rawPlacesA, ...rawPlacesB, ...labelsA, ...labelsB]
      .join(" ")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
  );

  let intersection = 0;
  let nonEntityOverlap = 0;
  for (const tok of tokensA) {
    if (setB.has(tok)) {
      intersection++;
      if (!entityWords.has(tok)) nonEntityOverlap++;
    }
  }
  const lexUnion = tokensA.length + tokensB.length - intersection;
  const lexicalSimilarity = exactNormalizedMatch ? 1 : lexUnion === 0 ? 0 : intersection / lexUnion;
  const minLen = Math.min(tokensA.length, tokensB.length);
  const overlapRecall = exactNormalizedMatch ? 1 : minLen === 0 ? 0 : intersection / minLen;

  if (!exactNormalizedMatch && nonEntityOverlap < 2 && lexicalSimilarity < 0.65) {
    return {
      compatible: false,
      contradictionDetected: false,
      conflictReason: "INSUFFICIENT_ACTION_OVERLAP",
      reason: "Shared keywords or entity names alone without matching factual action.",
      lexicalSimilarity: Number(lexicalSimilarity.toFixed(4)),
      overlapRecall: Number(overlapRecall.toFixed(4)),
      nonEntityOverlap,
    };
  }

  return {
    compatible: true,
    contradictionDetected: false,
    conflictReason: null,
    reason: exactNormalizedMatch
      ? "Normalized factual proposition matches identically."
      : `Shared factual proposition (${intersection} key terms aligned, matching polarity & scope).`,
    lexicalSimilarity: Number(lexicalSimilarity.toFixed(4)),
    overlapRecall: Number(overlapRecall.toFixed(4)),
    nonEntityOverlap,
    exactNormalizedMatch,
  };
}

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
 * 3-tier duplicate claim detection returning up to `limit` compatible candidates
 * classified into HIGH_CONFIDENCE, POSSIBLE, or NONE with strict proposition safeguards.
 */
export async function detectDuplicateClaims({
  text,
  embedding = null,
  embeddingModel = null,
  state = null,
  topic = null,
  userId = null,
  excludeClaimId = null,
  excludeSubmissionId = null,
  includeUnpublished = true,
  excludeBenchmark = false,
  limit = 3,
} = {}) {
  const normalizedProposition = normalizeClaimProposition(text);
  if (!normalizedProposition || normalizedProposition.length < 5) {
    return {
      matchOutcome: "NONE",
      normalizedProposition,
      matches: [],
      contradictionsBlocked: 0,
    };
  }

  const mockMode = isMockModeAllowed();
  const inferred = classifyClaimTopicAndState(normalizedProposition);
  const effectiveState = state || inferred.state;
  const effectiveTopic = topic || inferred.topic;

  let queryVector = Array.isArray(embedding) ? embedding : null;
  let queryModel =
    embeddingModel ||
    (isSemanticEmbeddingEnabled() ? NEURAL_EMBEDDING_MODEL : MOCK_EMBEDDING_MODEL);

  const freshnessCutoff = new Date(Date.now() - MAX_VERDICT_REUSE_AGE_DAYS * 24 * 60 * 60 * 1000);
  const allowedStatuses = includeUnpublished
    ? ["PUBLISHED", "AI_SUGGESTED", "IN_REVIEW", "ESCALATED"]
    : ["PUBLISHED"];

  const candidates = await prisma.claim.findMany({
    where: {
      checkable: true,
      matchedClaimId: null,
      createdAt: { gte: freshnessCutoff },
      submission: {
        status: { in: allowedStatuses },
        ...(mockMode && !excludeBenchmark ? {} : { isDemo: false }),
        ...(excludeSubmissionId ? { id: { not: excludeSubmissionId } } : {}),
      },
      ...(excludeClaimId ? { id: { not: excludeClaimId } } : {}),
    },
    include: {
      submission: {
        select: { id: true, type: true, status: true, createdAt: true },
      },
      evidence: {
        select: { id: true, retrievalStatus: true, contentHash: true },
      },
      _count: {
        select: { supports: true },
      },
    },
    orderBy: [{ publishedAt: "desc" }, { repeatCount: "desc" }, { createdAt: "desc" }],
    take: 150,
  });

  let contradictionsBlocked = 0;
  const compatibleEntries = [];

  for (const candidate of candidates) {
    if (
      effectiveTopic !== "General Election Information" &&
      candidate.topic &&
      candidate.topic !== "General Election Information" &&
      effectiveTopic !== candidate.topic
    ) {
      const normCheck = normalizeClaimProposition(candidate.text).toLowerCase();
      if (normCheck !== normalizedProposition.toLowerCase()) {
        continue;
      }
    }

    const pair = evaluateClaimPropositionPair(normalizedProposition, candidate.text, {
      incomingState: effectiveState,
      candidateState: candidate.state,
    });

    if (pair.contradictionDetected) {
      contradictionsBlocked++;
      continue;
    }
    if (!pair.compatible) {
      continue;
    }

    compatibleEntries.push({ candidate, pair });
  }

  if (compatibleEntries.length === 0) {
    return {
      matchOutcome: "NONE",
      normalizedProposition,
      matches: [],
      contradictionsBlocked,
    };
  }

  const needsSemanticEmbedding =
    (!queryVector || queryVector.length === 0) &&
    compatibleEntries.some(({ candidate, pair }) => !pair.exactNormalizedMatch && Array.isArray(candidate.embedding) && candidate.embedding.length > 0);

  if (needsSemanticEmbedding) {
    try {
      const raced = await Promise.race([
        generateEmbedding(normalizedProposition),
        new Promise((resolve) => setTimeout(() => resolve([]), 650)),
      ]);
      queryVector = Array.isArray(raced) ? raced : [];
      queryModel = queryModel || (isSemanticEmbeddingEnabled() ? NEURAL_EMBEDDING_MODEL : MOCK_EMBEDDING_MODEL);
    } catch {
      queryVector = [];
    }
  }

  const scoredMatches = [];

  for (const { candidate, pair } of compatibleEntries) {

    let vectorScore = 0;
    const sameModel =
      (!candidate.embeddingModel || candidate.embeddingModel === queryModel) &&
      Array.isArray(candidate.embedding) &&
      queryVector &&
      candidate.embedding.length > 0 &&
      candidate.embedding.length === queryVector.length;

    if (sameModel) {
      vectorScore = Math.max(0, cosineSimilarity(queryVector, candidate.embedding));
    }

    const lexicalBlend = Math.max(pair.lexicalSimilarity, (pair.overlapRecall || 0) * 0.78);
    const combinedScore = pair.exactNormalizedMatch
      ? 1.0
      : sameModel
      ? Math.min(0.99, Math.max(vectorScore * 0.55 + lexicalBlend * 0.45, lexicalBlend))
      : lexicalBlend;

    const roundedScore = Number(combinedScore.toFixed(4));

    let matchType = null;
    if (
      pair.exactNormalizedMatch ||
      (roundedScore >= HIGH_CONFIDENCE_DUPLICATE_THRESHOLD && pair.lexicalSimilarity >= 0.45)
    ) {
      matchType = "HIGH_CONFIDENCE";
    } else if (roundedScore >= POSSIBLE_DUPLICATE_THRESHOLD && (pair.lexicalSimilarity >= 0.25 || pair.nonEntityOverlap >= 3)) {
      matchType = "POSSIBLE";
    }

    if (!matchType) continue;

    scoredMatches.push({
      claim: candidate,
      claimId: candidate.id,
      submissionId: candidate.submissionId,
      text: candidate.text,
      finalVerdict: candidate.finalVerdict,
      aiVerdict: candidate.aiVerdict,
      aiConfidence: candidate.aiConfidence,
      publicationStatus: candidate.publishedAt && candidate.finalVerdict ? "PUBLISHED" : candidate.submission?.status || "IN_REVIEW",
      verificationStatus: candidate.finalVerdict ? "HUMAN_VERIFIED" : "AI_PRELIMINARY",
      publishedAt: candidate.publishedAt,
      topic: candidate.topic,
      state: candidate.state,
      repeatCount: candidate.repeatCount || 1,
      supportCount: candidate._count?.supports || 0,
      similarityScore: roundedScore,
      lexicalSimilarity: pair.lexicalSimilarity,
      matchType,
      matchExplanation: pair.reason,
    });
  }

  scoredMatches.sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === "HIGH_CONFIDENCE" ? -1 : 1;
    if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
    return (b.publishedAt ? 1 : 0) - (a.publishedAt ? 1 : 0);
  });

  const topMatches = scoredMatches.slice(0, Math.max(1, limit));

  if (userId && topMatches.length > 0) {
    const userVotes = await prisma.claimSupport.findMany({
      where: {
        userId,
        claimId: { in: topMatches.map((m) => m.claimId) },
      },
      select: { claimId: true },
    });
    const votedSet = new Set(userVotes.map((v) => v.claimId));
    for (const m of topMatches) {
      m.userSupported = votedSet.has(m.claimId);
    }
  } else {
    for (const m of topMatches) {
      m.userSupported = false;
    }
  }

  const matchOutcome =
    topMatches.length === 0
      ? "NONE"
      : topMatches[0].matchType === "HIGH_CONFIDENCE"
      ? "HIGH_CONFIDENCE"
      : "POSSIBLE";

  return {
    matchOutcome,
    normalizedProposition,
    matches: topMatches.map(({ claim: _omit, ...rest }) => rest),
    contradictionsBlocked,
  };
}

/**
 * Searches published, reviewer-approved claims for semantic duplicates above the cosine threshold,
 * checking embedding model consistency, dimensions, usable evidence presence, freshness, topic,
 * state jurisdiction, polarity, dates, phases, proper names, and quantities.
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

  const mockMode = isMockModeAllowed();
  const expectedModel =
    claimContext.embeddingModel ||
    (isSemanticEmbeddingEnabled() ? NEURAL_EMBEDDING_MODEL : MOCK_EMBEDDING_MODEL);

  const effectiveThreshold =
    threshold ?? (expectedModel === NEURAL_EMBEDDING_MODEL ? SEMANTIC_SIMILARITY_THRESHOLD : DEFAULT_SIMILARITY_THRESHOLD);

  const freshnessCutoff = new Date(Date.now() - MAX_VERDICT_REUSE_AGE_DAYS * 24 * 60 * 60 * 1000);

  const publishedClaims = await prisma.claim.findMany({
    where: {
      finalVerdict: { in: ["SUPPORTED", "CONTRADICTED", "MISLEADING"] },
      publishedAt: { not: null, gte: freshnessCutoff },
      // Never leak demo/benchmark seed claims into live or benchmark-isolated matching
      ...(mockMode && !claimContext.excludeBenchmark ? {} : { isDemo: false }),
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

    // Never compare vectors generated by incompatible embedding models
    if (candidate.embeddingModel && candidate.embeddingModel !== expectedModel) {
      continue;
    }
    if (candidate.embeddingDim && candidate.embeddingDim !== embedding.length) {
      continue;
    }

    // Never reuse a verdict that lacks verified evidence citations (strict live provenance in non-mock mode)
    if (!candidate.evidence || candidate.evidence.length === 0) continue;
    const hasVerifiedEvidence = mockMode
      ? candidate.evidence.some(
          (ev) => ev.retrievalStatus !== "DISCOVERED_UNRETRIEVED" && ev.retrievalStatus !== "FETCH_FAILED"
        )
      : candidate.evidence.some((ev) => ev.retrievalStatus === "RETRIEVED" && Boolean(ev.contentHash));
    if (!hasVerifiedEvidence) continue;

    // Respect distinct state/topic boundaries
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

    // Enforce full proposition compatibility (polarity, antonyms, year, date, phase, name, quantity)
    if (claimContext.claimText) {
      const pair = evaluateClaimPropositionPair(claimContext.claimText, candidate.text, {
        incomingState: claimContext.state,
        candidateState: candidate.state,
      });
      if (!pair.compatible) {
        continue;
      }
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

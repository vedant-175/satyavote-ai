import { SCORING_CONFIG } from "../../config/scoring";
import { extractDomain, getSourceCredibility } from "../../config/sources";
import {
  assessEvidenceSetForClaim,
  detectEvidenceConflicts,
} from "../evidence/assess";

const UNVERIFIED_RETRIEVAL_STATUSES = new Set([
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "EXTRACTION_FAILED",
  "LEGACY_UNVERIFIED",
  "DOMAIN_PROFILE",
]);

const DOCUMENTED_DISTORTION_PATTERN =
  /\b(misleading|out of context|partly false|partially true|selectively quoted|omitted context|distorted|exaggerated|half-truth|missing context|manipulated caption)\b/i;

function isUsableEvidenceItem(item) {
  if (!item) return false;
  if (item.kind === "SOURCE_CREDIBILITY") {
    return item.stance === "CONTRADICTS";
  }
  if (item.retrievalStatus && UNVERIFIED_RETRIEVAL_STATUSES.has(item.retrievalStatus)) {
    return false;
  }
  return true;
}

function getFreshnessMultiplier(publicationTimestamp) {
  if (!publicationTimestamp) return 1.0;
  const ageDays = (Date.now() - new Date(publicationTimestamp).getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays > 1825) return 0.7;
  if (ageDays > 1095) return 0.88;
  return 1.0;
}

function hasDemonstratedImageMisattribution(imageFlags = []) {
  return (imageFlags || []).some((flag) => {
    const f = String(flag || "").toLowerCase();
    return (
      f.includes("recycled media misattribution") ||
      f.includes("temporal attribution mismatch") ||
      f.includes("circulating as current election content") ||
      f.includes("older than the claimed event: exif timestamp")
    );
  });
}

function hasDocumentedDistortionEvidence(assessedItems = []) {
  return assessedItems.some((item) => {
    if (item.relevanceStatus === "IRRELEVANT" || item.assessedStance === "UNAVAILABLE") return false;
    const rating = String(item.rawJson?.textualRating || "");
    const titleAndText = `${item.title || ""} ${item.exactPassage || item.snippet || ""}`;
    const fcTier = item.rawJson?.factCheckMatch?.tier;
    if (fcTier && ["TOPIC_ONLY", "NO_MATCH", "PARTIAL_MATCH"].includes(fcTier)) return false;

    return (
      (item.kind === "FACT_CHECK" || item.kind === "OFFICIAL") &&
      (DOCUMENTED_DISTORTION_PATTERN.test(rating) || DOCUMENTED_DISTORTION_PATTERN.test(titleAndText))
    );
  });
}

function getUniqueRelevantHostStats(items = []) {
  const seenHosts = new Set();
  let independentCount = 0;
  let hasOfficial = false;
  let hasCredible = false;
  let hasNonPartisanReliable = false;
  let maxFresh = 0;

  for (const item of items) {
    const host = item.actualHostname || extractDomain(item.url || item.sourceName || "");
    const cred = getSourceCredibility(host);
    const authority = item.sourceAuthority || cred.tier || "UNKNOWN";

    if (authority === "OFFICIAL" || item.kind === "OFFICIAL") hasOfficial = true;
    if (authority === "CREDIBLE" || item.kind === "FACT_CHECK") hasCredible = true;
    if (
      authority === "OFFICIAL" ||
      authority === "CREDIBLE" ||
      authority === "MAINSTREAM" ||
      item.kind === "OFFICIAL" ||
      item.kind === "FACT_CHECK"
    ) {
      hasNonPartisanReliable = true;
    }

    if (item.isIndependent !== false) {
      if (!host || !seenHosts.has(host)) {
        if (host) seenHosts.add(host);
        independentCount++;
      }
    }

    maxFresh = Math.max(maxFresh, getFreshnessMultiplier(item.publicationTimestamp || item.publicationDate));
  }

  return {
    independentCount,
    uniqueHostCount: seenHosts.size,
    hasOfficial,
    hasCredible,
    hasNonPartisanReliable,
    onlyLowOrPolitical: !hasNonPartisanReliable && items.length > 0,
    maxFresh: maxFresh || 1.0,
  };
}

/**
 * Validates LLM-returned evidence IDs strictly against the exact DB Evidence set belonging to the claim.
 */
export function validateReturnedEvidenceIds(returnedIds = [], storedEvidence = []) {
  const validIdSet = new Set((storedEvidence || []).map((e) => e.id).filter(Boolean));
  const validIds = [];
  const rejectedIds = [];

  for (const rawId of Array.isArray(returnedIds) ? returnedIds : []) {
    const id = String(rawId || "").trim();
    if (!id) continue;
    if (validIdSet.has(id) && !validIds.includes(id)) {
      validIds.push(id);
    } else if (!validIdSet.has(id)) {
      rejectedIds.push(id);
    }
  }

  return { validIds, rejectedIds };
}

function buildConfidenceMeta(evidenceQualityScore, verdictCertaintyScore, extraNotes = []) {
  return {
    kind: "INTERNAL_HEURISTIC_ESTIMATE",
    calibrated: false,
    evidenceQualityScore: Math.round(Math.max(0, Math.min(1, evidenceQualityScore)) * 100) / 100,
    verdictCertaintyScore: Math.round(Math.max(0, Math.min(1, verdictCertaintyScore)) * 100) / 100,
    note: "Internal heuristic score reflecting source reliability, proposition entailment, and independence; not a statistically calibrated probability.",
    factors: extraNotes,
  };
}

/**
 * Authoritative V2.1 Deterministic Verdict Arbitration & Heuristic Confidence Scorer.
 * Computes verdict strictly from verified evidence entailment, scope checks, authority,
 * independence, and conflicts without artificial inflation or unrestricted LLM overrides.
 */
export function computeClaimScoreAndVerdict(input) {
  const config = {
    ...SCORING_CONFIG,
    ...input.customConfig,
    weights: { ...SCORING_CONFIG.weights, ...input.customConfig?.weights },
    thresholds: { ...SCORING_CONFIG.thresholds, ...input.customConfig?.thresholds },
  };

  const { weights, thresholds } = config;
  const {
    checkable,
    evidence = [],
    imageFlags = [],
    translationStatus = null,
    translationFailed = false,
    requiresTranslationReview = false,
  } = input;
  const claimInput = {
    text: input.text || input.claimText || "",
    entities: input.entities || [],
  };

  // Hard Gate 1: Translation failure / material uncertainty MUST block automated verdicts
  if (translationFailed || translationStatus === "FAILED_ORIGINAL_ONLY" || (requiresTranslationReview && !input.translationVerified)) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "NEEDS_REVIEW",
      confidence: 0.0,
      confidenceMeta: buildConfidenceMeta(0, 0, ["Blocked due to failed or uncertain translation"]),
      needsHumanReview: true,
      reasoning:
        "Translation failed or carried material uncertainty; original text preserved and claim routed to human translation review.",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  // Hard Gate 2: Non-Checkable Statements
  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      arbitrationCategory: "NOT_CHECKABLE",
      confidence: 1.0,
      confidenceMeta: buildConfidenceMeta(1.0, 1.0, ["Statement classified as non-factual / non-checkable"]),
      needsHumanReview: false,
      reasoning:
        "Statement identified as non-checkable (subjective political opinion, slogan, question, satire, incomplete fragment, ambiguity, or future prediction).",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  const usableEvidence = (evidence || []).filter(isUsableEvidenceItem);

  if (usableEvidence.length === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.0,
      confidenceMeta: buildConfidenceMeta(0, 0, ["Zero usable retrieved evidence items"]),
      needsHumanReview: true,
      reasoning:
        "No independently retrieved and verified source passages could be confirmed across official election authorities, fact-checkers, or web sources.",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  const assessedEvidence = assessEvidenceSetForClaim(claimInput, usableEvidence);
  const conflicts = detectEvidenceConflicts(assessedEvidence);

  const relevantEvidence = assessedEvidence.filter(
    (e) =>
      e.relevanceStatus !== "IRRELEVANT" &&
      e.assessedStance !== "IRRELEVANT" &&
      e.assessedStance !== "UNAVAILABLE" &&
      e.assessedStance !== "INSUFFICIENT"
  );

  if (relevantEvidence.length === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.15,
      confidenceMeta: buildConfidenceMeta(0.15, 0.15, ["All retrieved pages failed proposition relevance checks"]),
      needsHumanReview: true,
      reasoning:
        "Retrieved pages lacked proposition relevance or conflicted on dates, phase, candidate identity, or jurisdiction; cannot verify claim.",
      usedEvidenceIds: [],
      assessedEvidence,
      conflicts,
    };
  }

  const contradictItems = [];
  const supportItems = [];
  const neutralItems = [];

  for (const item of relevantEvidence) {
    const stance = item.assessedStance || item.stance || "NEUTRAL";
    if (stance === "CONTRADICTS") contradictItems.push(item);
    else if (stance === "SUPPORTS") supportItems.push(item);
    else neutralItems.push(item);
  }

  const hasMisattributedMedia = hasDemonstratedImageMisattribution(imageFlags);
  const hasDocumentedDistortion = hasDocumentedDistortionEvidence(assessedEvidence);

  const avgRelevance =
    relevantEvidence.reduce((s, e) => s + Number(e.relevanceScore || 0), 0) / relevantEvidence.length;

  if (contradictItems.length === 0 && supportItems.length === 0) {
    if (hasMisattributedMedia) {
      return {
        verdict: "MISLEADING",
        arbitrationCategory: "MISLEADING",
        confidence: 0.72,
        confidenceMeta: buildConfidenceMeta(avgRelevance, 0.72, ["Demonstrated recycled/historical media misattribution"]),
        needsHumanReview: true,
        reasoning:
          "Forensic image provenance demonstrates that historical imagery was paired with a contradicting current event or timeframe claim.",
        usedEvidenceIds: [],
        assessedEvidence,
        conflicts,
      };
    }

    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: Math.round(Math.min(0.28, avgRelevance * 0.4) * 100) / 100,
      confidenceMeta: buildConfidenceMeta(avgRelevance, 0.25, ["Only neutral background context found"]),
      needsHumanReview: true,
      reasoning:
        "Relevant sources were retrieved, but none directly entail or refute the exact claim proposition.",
      usedEvidenceIds: neutralItems.map((e) => e.id).filter(Boolean),
      assessedEvidence,
      conflicts,
    };
  }

  const contradictHostStats = getUniqueRelevantHostStats(
    contradictItems.filter((e) => e.kind !== "SOURCE_CREDIBILITY")
  );
  const supportHostStats = getUniqueRelevantHostStats(supportItems);

  // Weighted accumulators respecting provenance, entailment strength, independence, and freshness
  const uniqueWeightSum = (items, baseWeight, stanceTotalIndependentCount = 0) => {
    if (items.length === 0) return 0;
    let totalFactor = 0;
    let independentCount = 0;
    const seen = new Set();
    const seenClusters = new Set();

    for (const item of items) {
      const host = item.actualHostname || extractDomain(item.url || item.sourceName || "");
      const clusterKey = item.sourceIndependence?.clusterKey || null;
      const isCrossStanceHostOnly =
        item.isIndependent === false &&
        item.sourceIndependence?.reason?.startsWith("Duplicate domain");

      if ((!isCrossStanceHostOnly && item.isIndependent === false) || (host && seen.has(host)) || (clusterKey && seenClusters.has(clusterKey))) {
        continue;
      }
      if (host) seen.add(host);
      if (clusterKey) seenClusters.add(clusterKey);
      independentCount++;
      const fresh = getFreshnessMultiplier(item.publicationTimestamp || item.publicationDate);
      const rawEntail =
        item.entailmentConfidence !== undefined && item.entailmentConfidence !== null
          ? Number(item.entailmentConfidence)
          : item.relevanceScore !== undefined && item.relevanceScore !== null
          ? Number(item.relevanceScore)
          : 0.65;
      const clampedEntail = Math.max(0.05, Math.min(1.0, rawEntail));
      totalFactor = Math.max(totalFactor, fresh * clampedEntail);
    }

    if (independentCount === 0) {
      totalFactor = 0.4;
      independentCount = 1;
    }

    const effectiveCorroboration = Math.max(independentCount, stanceTotalIndependentCount);
    const multiplicityBonus = effectiveCorroboration >= 2 ? 0.96 : 0.82;
    return Math.min(1.0, multiplicityBonus * totalFactor) * baseWeight;
  };

  let contradictWeight = 0;
  let supportWeight = 0;

  const factCheckContradicts = contradictItems.filter((e) => e.kind === "FACT_CHECK");
  const factCheckSupports = supportItems.filter((e) => e.kind === "FACT_CHECK");
  contradictWeight += uniqueWeightSum(factCheckContradicts, weights.matchingFactCheck, contradictHostStats.independentCount);
  supportWeight += uniqueWeightSum(factCheckSupports, weights.matchingFactCheck, supportHostStats.independentCount);

  const officialContradicts = contradictItems.filter((e) => e.kind === "OFFICIAL");
  const officialSupports = supportItems.filter((e) => e.kind === "OFFICIAL");
  contradictWeight += uniqueWeightSum(officialContradicts, weights.officialSource, contradictHostStats.independentCount);
  supportWeight += uniqueWeightSum(officialSupports, weights.officialSource, supportHostStats.independentCount);

  contradictWeight +=
    Math.min(1.0, contradictHostStats.independentCount * 0.42) *
    weights.independentCredibleAgreement;
  supportWeight +=
    Math.min(1.0, supportHostStats.independentCount * 0.42) *
    weights.independentCredibleAgreement;

  const sourceCredContradicts = contradictItems.filter((e) => e.kind === "SOURCE_CREDIBILITY");
  contradictWeight += Math.min(1.0, sourceCredContradicts.length) * weights.sourceCredibility;

  if (hasMisattributedMedia) {
    contradictWeight += weights.imageForensicsPenalty;
    supportWeight = Math.max(0, supportWeight - 0.2);
  }

  const totalScore = contradictWeight + supportWeight;
  const usedEvidenceIds = [...contradictItems, ...supportItems].map((e) => e.id).filter(Boolean);

  // Conflict rule -> UNVERIFIED / NEEDS_CONTEXT
  const weightDiff = Math.abs(contradictWeight - supportWeight);
  if (
    conflicts.hasFactCheckDisagreement ||
    conflicts.temporalConflict ||
    (contradictItems.length > 0 && supportItems.length > 0 && weightDiff < 0.35)
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "NEEDS_CONTEXT",
      confidence: 0.38,
      confidenceMeta: buildConfidenceMeta(avgRelevance, 0.38, ["Unresolved source conflict detected"]),
      needsHumanReview: true,
      reasoning:
        conflicts.summary ||
        `Conflicting evidence detected across independent sources (${contradictItems.length} contradicting, ${supportItems.length} supporting). Human review required.`,
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  if (hasMisattributedMedia) {
    const misConf = Math.round(Math.min(0.85, Math.max(0.6, totalScore)) * 100) / 100;
    return {
      verdict: "MISLEADING",
      arbitrationCategory: "MISLEADING",
      confidence: misConf,
      confidenceMeta: buildConfidenceMeta(avgRelevance, misConf, ["Documented image-caption timeline contradiction"]),
      needsHumanReview: true,
      reasoning:
        "Forensic provenance indicates historical imagery was recycled with a contradicting election timeframe or attribution context.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  const dominantItems = contradictWeight > supportWeight ? contradictItems : supportItems;
  const dominantStats = contradictWeight > supportWeight ? contradictHostStats : supportHostStats;

  // Single partisan/political or unknown source CANNOT yield SUPPORTED/CONTRADICTED
  if (
    dominantStats.onlyLowOrPolitical &&
    !dominantStats.hasOfficial &&
    !dominantStats.hasCredible
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.32,
      confidenceMeta: buildConfidenceMeta(avgRelevance, 0.32, ["Low-authority or partisan sources only"]),
      needsHumanReview: true,
      reasoning:
        "Insufficient authoritative corroboration: only unaccredited or partisan/political sources addressed this claim; cannot establish SUPPORTED or CONTRADICTED without independent verification.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Single general web source without official/fact-check authority cannot produce consensus
  if (
    dominantItems.length > 0 &&
    !dominantStats.hasOfficial &&
    !dominantStats.hasCredible &&
    dominantStats.independentCount < thresholds.minCredibleSourcesForConsensus
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.39,
      confidenceMeta: buildConfidenceMeta(avgRelevance, 0.39, ["Single general web report lacks independent corroboration"]),
      needsHumanReview: true,
      reasoning:
        "Insufficient authoritative corroboration: a single general web report requires independent corroboration or official authority before verification.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  const rawScore = Math.min(0.95, totalScore);
  if (rawScore < thresholds.minConfidence || totalScore === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: Math.round(rawScore * 100) / 100,
      confidenceMeta: buildConfidenceMeta(avgRelevance, rawScore, ["Below conservative arbitration certainty threshold"]),
      needsHumanReview: true,
      reasoning: `Insufficient authoritative evidence strength (${relevantEvidence.length} relevant item(s)) to establish or refute claim.`,
      usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
      assessedEvidence,
      conflicts,
    };
  }

  if (contradictWeight > supportWeight) {
    // A single authoritative source alone is capped below highConfidence (0.80) and requires human review
    const singleHostCap = dominantStats.independentCount >= 2 ? 0.94 : 0.74;
    const conflictPenalty = conflicts.hasConflict ? 0.85 : 1.0;
    // Freshness is already weighted per-evidence inside uniqueWeightSum — never square it here!
    const certainty = Math.min(singleHostCap, contradictWeight * conflictPenalty);
    if (certainty < thresholds.minConfidence) {
      return {
        verdict: "UNVERIFIED",
        arbitrationCategory: "UNVERIFIED",
        confidence: Math.round(certainty * 100) / 100,
        confidenceMeta: buildConfidenceMeta(avgRelevance, certainty, [
          "Contradicting weight decayed below arbitration threshold (freshness/conflict penalty)",
        ]),
        needsHumanReview: true,
        reasoning: "Evidence signals weakened by staleness or conflicting context below verification threshold.",
        usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
        assessedEvidence,
        conflicts,
      };
    }
    const confidence = Math.round(certainty * 100) / 100;

    // Documented distortion/out-of-context fact-check with credible rating -> MISLEADING or CONTRADICTED
    const verdict =
      hasDocumentedDistortion &&
      factCheckContradicts.some((f) => /\bmisleading|out of context|partly false\b/i.test(f.rawJson?.textualRating || "")) &&
      !officialContradicts.length
        ? "MISLEADING"
        : "CONTRADICTED";

    const topDebunker =
      factCheckContradicts[0]?.sourceName ||
      officialContradicts[0]?.sourceName ||
      contradictItems[0]?.sourceName;
    const reasons = [];
    if (officialContradicts.length > 0) {
      reasons.push(`Directly contradicted by official election authority (${officialContradicts[0].sourceName})`);
    }
    if (factCheckContradicts.length > 0) {
      reasons.push(`Debunked by verified fact-checking organization (${factCheckContradicts[0].sourceName})`);
    }
    if (reasons.length === 0) {
      reasons.push(`Disproven across ${dominantStats.independentCount} independent source(s) including ${topDebunker || "credible reporting"}`);
    }

    const factors = [
      `Independent contradicting sources: ${dominantStats.independentCount}`,
      ...(dominantStats.independentCount < 2 ? ["Single-source confidence cap applied (< 0.80)"] : ["Multi-source corroboration"]),
      ...(conflicts.hasConflict ? ["Conflict uncertainty penalty applied"] : []),
      ...(dominantStats.maxFresh < 1 ? ["Historical age freshness attenuation applied"] : []),
    ];

    return {
      verdict,
      arbitrationCategory: verdict === "MISLEADING" ? "MISLEADING" : "FALSE",
      confidence,
      confidenceMeta: buildConfidenceMeta(avgRelevance, confidence, factors),
      needsHumanReview: confidence < thresholds.highConfidence || verdict === "MISLEADING",
      reasoning: reasons.join(". ") + ".",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  if (supportWeight > contradictWeight) {
    // A single authoritative source alone is capped below highConfidence (0.80) and requires human review
    const singleHostCap = dominantStats.independentCount >= 2 ? 0.94 : 0.74;
    const conflictPenalty = conflicts.hasConflict ? 0.85 : 1.0;
    // Freshness is already weighted per-evidence inside uniqueWeightSum — never square it here!
    const certainty = Math.min(singleHostCap, supportWeight * conflictPenalty);
    if (certainty < thresholds.minConfidence) {
      return {
        verdict: "UNVERIFIED",
        arbitrationCategory: "UNVERIFIED",
        confidence: Math.round(certainty * 100) / 100,
        confidenceMeta: buildConfidenceMeta(avgRelevance, certainty, [
          "Supporting weight decayed below arbitration threshold (freshness/conflict penalty)",
        ]),
        needsHumanReview: true,
        reasoning: "Evidence signals weakened by staleness or conflicting context below verification threshold.",
        usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
        assessedEvidence,
        conflicts,
      };
    }
    const confidence = Math.round(certainty * 100) / 100;

    const topSupporter =
      officialSupports[0]?.sourceName ||
      factCheckSupports[0]?.sourceName ||
      supportItems[0]?.sourceName;
    const reasons = [];
    if (officialSupports.length > 0) {
      reasons.push(`Directly corroborated by official source (${officialSupports[0].sourceName})`);
    }
    if (factCheckSupports.length > 0) {
      reasons.push(`Confirmed by verified fact-checking analysis (${factCheckSupports[0].sourceName})`);
    }
    if (dominantStats.independentCount >= thresholds.minCredibleSourcesForConsensus) {
      reasons.push(`Corroborated across ${dominantStats.independentCount} independent sources`);
    }
    if (reasons.length === 0) {
      reasons.push(`Supported by verified reporting from ${topSupporter || "established sources"}`);
    }

    const factors = [
      `Independent supporting sources: ${dominantStats.independentCount}`,
      ...(dominantStats.independentCount < 2 ? ["Single-source confidence cap applied (< 0.80)"] : ["Multi-source corroboration"]),
      ...(conflicts.hasConflict ? ["Conflict uncertainty penalty applied"] : []),
      ...(dominantStats.maxFresh < 1 ? ["Historical age freshness attenuation applied"] : []),
    ];

    return {
      verdict: "SUPPORTED",
      arbitrationCategory: "SUPPORTED",
      confidence,
      confidenceMeta: buildConfidenceMeta(avgRelevance, confidence, factors),
      needsHumanReview: confidence < thresholds.highConfidence,
      reasoning: reasons.join(". ") + ".",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  return {
    verdict: "UNVERIFIED",
    arbitrationCategory: "UNVERIFIED",
    confidence: 0.35,
    confidenceMeta: buildConfidenceMeta(avgRelevance, 0.35, ["Balanced/inconclusive signals"]),
    needsHumanReview: true,
    reasoning: "Retrieved evidence was inconclusive without decisive entailment.",
    usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
    assessedEvidence,
    conflicts,
  };
}

/**
 * Authoritative V2.1 Deterministic Reconciliation Layer.
 * ZERO UNRESTRICTED AI OVERRIDES:
 * - LLM CANNOT promote NEUTRAL passages to SUPPORTS or CONTRADICTS.
 * - LLM CANNOT force MISLEADING unless documented distortion/misattribution exists in evidence/forensics.
 * - LLM CANNOT bypass translation failure, zero-evidence, single-partisan, or conflict rules.
 */
export function reconcileJudgementWithDeterministicScoring({
  llmJudgement,
  storedEvidence = [],
  checkable = true,
  imageFlags = [],
  claimText = "",
  entities = [],
  translationStatus = null,
  translationFailed = false,
  requiresTranslationReview = false,
}) {
  if (
    translationFailed ||
    translationStatus === "UNSUPPORTED_LANGUAGE" ||
    translationStatus === "FAILED_ORIGINAL_ONLY" ||
    requiresTranslationReview
  ) {
    const isUnsupported = translationStatus === "UNSUPPORTED_LANGUAGE";
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "NEEDS_REVIEW",
      confidence: 0.0,
      confidenceMeta: buildConfidenceMeta(0, 0, [
        isUnsupported ? "English-only verification gate blocked non-English input" : "Language gate blocked verdict",
      ]),
      reasoning: isUnsupported
        ? "English-only verification mode: non-English content is not supported for automated verification and was routed to human review."
        : "Language validation blocked automated verdict; original text preserved and routed to human review.",
      usedEvidenceIds: [],
      rejectedEvidenceIds: [],
      assessedEvidence: [],
      limitations: [isUnsupported ? "Non-English content blocked in English-only mode." : "Unverified language conversion."],
    };
  }

  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      arbitrationCategory: "NOT_CHECKABLE",
      confidence: 1.0,
      confidenceMeta: buildConfidenceMeta(1.0, 1.0, ["Non-checkable statement"]),
      reasoning:
        llmJudgement?.reasoning ||
        "Statement identified as a non-checkable opinion, slogan, question, satire, incomplete fragment, or prediction.",
      usedEvidenceIds: [],
      rejectedEvidenceIds: [],
      assessedEvidence: [],
      limitations: [],
    };
  }

  const { validIds, rejectedIds } = validateReturnedEvidenceIds(
    llmJudgement?.usedEvidenceIds || [],
    storedEvidence
  );

  // Authoritative deterministic arbitration ONLY — NEVER promote neutral evidence via LLM!
  const det = computeClaimScoreAndVerdict({
    text: claimText,
    entities,
    checkable,
    evidence: storedEvidence,
    imageFlags,
    translationStatus,
    translationFailed,
    requiresTranslationReview,
  });

  const relevantIdSet = new Set(
    (det.assessedEvidence || [])
      .filter((e) => e.relevanceStatus !== "IRRELEVANT" && e.assessedStance !== "IRRELEVANT" && e.assessedStance !== "UNAVAILABLE")
      .map((e) => e.id)
      .filter(Boolean)
  );
  const safeCitedIds = validIds.filter((id) => relevantIdSet.has(id));
  const finalUsedIds =
    det.usedEvidenceIds.length > 0 ? det.usedEvidenceIds : safeCitedIds;

  // MISLEADING ONLY allowed if deterministic evidence/image forensics proved distortion or misattribution
  const hasDistortionProof =
    hasDemonstratedImageMisattribution(imageFlags) ||
    hasDocumentedDistortionEvidence(det.assessedEvidence || []);

  const finalVerdict =
    det.verdict === "MISLEADING" && !hasDistortionProof
      ? "UNVERIFIED"
      : det.verdict;

  const llmText =
    llmJudgement?.reasoning &&
    finalVerdict === llmJudgement?.verdict &&
    rejectedIds.length === 0
      ? `${llmJudgement.reasoning} [Deterministic arbitration: ${det.reasoning}]`
      : det.reasoning;

  const limitations = Array.from(
    new Set([
      ...(llmJudgement?.limitations || []),
      ...((det.assessedEvidence || []).flatMap((e) => e.limitations || [])),
      ...(llmJudgement?.verdict && llmJudgement.verdict !== finalVerdict
        ? [`LLM provisional suggestion (${llmJudgement.verdict}) was overridden by deterministic evidence policy (${finalVerdict}).`]
        : []),
      ...(rejectedIds.length > 0
        ? [`Stripped ${rejectedIds.length} invalid or unretrieved evidence reference(s).`]
        : []),
    ])
  ).slice(0, 10);

  return {
    verdict: finalVerdict,
    arbitrationCategory: finalVerdict === "UNVERIFIED" && det.conflicts?.hasConflict ? "NEEDS_CONTEXT" : det.arbitrationCategory,
    confidence: det.confidence,
    confidenceMeta: det.confidenceMeta,
    reasoning: llmText,
    usedEvidenceIds: finalUsedIds,
    rejectedEvidenceIds: rejectedIds,
    assessedEvidence: det.assessedEvidence,
    conflicts: det.conflicts,
    limitations,
  };
}

/**
 * Aggregates individual atomic claim verdicts into a submission-level summary.
 */
export function aggregateSubmissionVerdicts(claims = []) {
  const totalClaimsCount = claims.length;
  const checkableClaims = claims.filter((c) => c.checkable);
  const checkableClaimsCount = checkableClaims.length;

  const verdictCounts = {
    SUPPORTED: 0,
    CONTRADICTED: 0,
    MISLEADING: 0,
    UNVERIFIED: 0,
    NOT_CHECKABLE: 0,
  };

  for (const c of claims) {
    const v = c.verdict || c.aiVerdict || "UNVERIFIED";
    verdictCounts[v] = (verdictCounts[v] || 0) + 1;
  }

  if (totalClaimsCount === 0) {
    return {
      summaryVerdict: "UNVERIFIED",
      overallConfidence: 0.0,
      summaryText: "No claims extracted from the submission for verification.",
      totalClaimsCount: 0,
      checkableClaimsCount: 0,
      verdictCounts,
    };
  }

  if (checkableClaimsCount === 0) {
    return {
      summaryVerdict: "NOT_CHECKABLE",
      overallConfidence: 1.0,
      summaryText: "Submission contains opinions, slogans, questions, or non-factual statements requiring no factual adjudication.",
      totalClaimsCount,
      checkableClaimsCount: 0,
      verdictCounts,
    };
  }

  let summaryVerdict = "UNVERIFIED";
  if (verdictCounts.CONTRADICTED > 0) {
    summaryVerdict = "CONTRADICTED";
  } else if (verdictCounts.MISLEADING > 0) {
    summaryVerdict = "MISLEADING";
  } else if (verdictCounts.SUPPORTED === checkableClaimsCount && checkableClaimsCount > 0) {
    summaryVerdict = "SUPPORTED";
  } else if (verdictCounts.SUPPORTED > 0 && verdictCounts.UNVERIFIED > 0) {
    summaryVerdict = "UNVERIFIED";
  }

  const relevantConfs = checkableClaims
    .filter((c) => (c.verdict || c.aiVerdict) !== "UNVERIFIED")
    .map((c) => c.confidence ?? c.aiConfidence ?? 0);

  const overallConfidence =
    relevantConfs.length > 0
      ? Math.round((relevantConfs.reduce((sum, val) => sum + val, 0) / relevantConfs.length) * 100) / 100
      : 0.0;

  let summaryText = `Analyzed ${totalClaimsCount} claim(s) (${checkableClaimsCount} checkable). `;
  if (summaryVerdict === "CONTRADICTED") {
    summaryText += `${verdictCounts.CONTRADICTED} factual claim(s) contradicted by retrieved authoritative sources.`;
  } else if (summaryVerdict === "MISLEADING") {
    summaryText += `${verdictCounts.MISLEADING} claim(s) flagged as misleading or out-of-context.`;
  } else if (summaryVerdict === "SUPPORTED") {
    summaryText += `All ${checkableClaimsCount} checkable claim(s) corroborated by retrieved evidence.`;
  } else {
    summaryText += "Insufficient verified corroboration; routed to human reviewer.";
  }

  return {
    summaryVerdict,
    overallConfidence,
    summaryText,
    totalClaimsCount,
    checkableClaimsCount,
    verdictCounts,
  };
}

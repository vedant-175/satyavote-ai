import { SCORING_CONFIG } from "../../config/scoring";
import { extractDomain, getSourceCredibility } from "../../config/sources";
import {
  assessEvidenceSetForClaim,
  detectEvidenceConflicts,
} from "../evidence/assess";

const UNVERIFIED_RETRIEVAL_STATUSES = new Set([
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "LEGACY_UNVERIFIED",
  "DOMAIN_PROFILE",
]);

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
  if (ageDays > 730) return 0.65;
  if (ageDays > 365) return 0.8;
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

    if (authority === "OFFICIAL") hasOfficial = true;
    if (authority === "CREDIBLE" || item.kind === "FACT_CHECK") hasCredible = true;
    if (authority === "OFFICIAL" || authority === "CREDIBLE" || authority === "MAINSTREAM") {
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

/**
 * Computes an explainable deterministic verdict and confidence score per claim
 * from separated relevance, entailment, independence, authority, freshness, and conflict signals.
 */
export function computeClaimScoreAndVerdict(input) {
  const config = {
    ...SCORING_CONFIG,
    ...input.customConfig,
    weights: { ...SCORING_CONFIG.weights, ...input.customConfig?.weights },
    thresholds: { ...SCORING_CONFIG.thresholds, ...input.customConfig?.thresholds },
  };

  const { weights, thresholds } = config;
  const { checkable, evidence = [], imageFlags = [], translationStatus = null } = input;
  const claimInput = {
    text: input.text || input.claimText || "",
    entities: input.entities || [],
  };

  // Rule 1: Translation failure without reliable English or verified original evidence -> UNVERIFIED
  if (translationStatus === "FAILED_ORIGINAL_ONLY" && (evidence || []).length === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "NEEDS_REVIEW",
      confidence: 0.0,
      needsHumanReview: true,
      reasoning:
        "Multilingual translation failed in live mode and no verified original-language evidence could be retrieved; routed to human translation review.",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  // Rule 2: Non-Checkable Claims (Opinions, Predictions, Slogans, Questions, Satire, Ambiguous, Incomplete)
  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      arbitrationCategory: "NOT_CHECKABLE",
      confidence: 1.0,
      needsHumanReview: false,
      reasoning:
        "Statement identified as non-checkable (subjective opinion, slogan, question, satire, incomplete fragment, ambiguity, or future prediction).",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  // Filter out unretrieved/unreachable items so discovery leads NEVER count as proof
  const usableEvidence = (evidence || []).filter(isUsableEvidenceItem);

  if (usableEvidence.length === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.0,
      needsHumanReview: true,
      reasoning:
        "No independently retrieved and verified source passages could be confirmed across official election authorities, fact-checkers, or web sources.",
      usedEvidenceIds: [],
      assessedEvidence: [],
      conflicts: null,
    };
  }

  // Run full 8-concept V2 evidence assessment across usable retrieved items
  const assessedEvidence = assessEvidenceSetForClaim(claimInput, usableEvidence);
  const conflicts = detectEvidenceConflicts(assessedEvidence);

  // Exclude IRRELEVANT, UNAVAILABLE, and INSUFFICIENT items from proving or disproving a claim!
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
      confidence: 0.18,
      needsHumanReview: true,
      reasoning:
        "Retrieved pages lacked semantic proposition relevance or matched only a different event/date/jurisdiction; cannot confirm or refute claim.",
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

  // Only MISLEADING via demonstrated media context contradiction if media is truly misattributed
  const hasMisattributedMedia = hasDemonstratedImageMisattribution(imageFlags);

  if (contradictItems.length === 0 && supportItems.length === 0) {
    if (hasMisattributedMedia) {
      return {
        verdict: "MISLEADING",
        arbitrationCategory: "MISLEADING",
        confidence: 0.72,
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
      confidence: 0.25,
      needsHumanReview: true,
      reasoning:
        "Relevant background sources retrieved, but none directly confirm or refute the exact claim proposition.",
      usedEvidenceIds: neutralItems.map((e) => e.id).filter(Boolean),
      assessedEvidence,
      conflicts,
    };
  }

  // Calculate Weighted Signal Accumulators respecting relevanceScore, authority, independence, freshness
  // Note: Independence deduplicates same-side amplification (same host or syndicated wire cluster),
  // without silencing an opposing-stance clarification published on the same portal (e.g. ECI clarifying ECI rules).
  const uniqueWeightSum = (items, baseWeight) => {
    if (items.length === 0) return 0;
    let bestFactor = 0;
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
      const relWeight = Math.max(0.45, Number(item.relevanceScore || 0.7));
      bestFactor = Math.max(bestFactor, fresh * relWeight);
    }

    if (independentCount === 0) {
      bestFactor = 0.4;
      independentCount = 1;
    }

    return Math.min(1.0, independentCount * 0.7 * bestFactor) * baseWeight;
  };

  let contradictWeight = 0;
  let supportWeight = 0;

  const factCheckContradicts = contradictItems.filter((e) => e.kind === "FACT_CHECK");
  const factCheckSupports = supportItems.filter((e) => e.kind === "FACT_CHECK");
  contradictWeight += uniqueWeightSum(factCheckContradicts, weights.matchingFactCheck);
  supportWeight += uniqueWeightSum(factCheckSupports, weights.matchingFactCheck);

  const officialContradicts = contradictItems.filter((e) => e.kind === "OFFICIAL");
  const officialSupports = supportItems.filter((e) => e.kind === "OFFICIAL");
  contradictWeight += uniqueWeightSum(officialContradicts, weights.officialSource);
  supportWeight += uniqueWeightSum(officialSupports, weights.officialSource);

  const contradictHostStats = getUniqueRelevantHostStats(
    contradictItems.filter((e) => e.kind !== "SOURCE_CREDIBILITY")
  );
  const supportHostStats = getUniqueRelevantHostStats(supportItems);

  contradictWeight +=
    Math.min(1.0, contradictHostStats.uniqueHostCount * 0.4) *
    weights.independentCredibleAgreement;
  supportWeight +=
    Math.min(1.0, supportHostStats.uniqueHostCount * 0.4) *
    weights.independentCredibleAgreement;

  const sourceCredContradicts = contradictItems.filter((e) => e.kind === "SOURCE_CREDIBILITY");
  contradictWeight += Math.min(1.0, sourceCredContradicts.length) * weights.sourceCredibility;

  if (hasMisattributedMedia) {
    contradictWeight += weights.imageForensicsPenalty;
    supportWeight = Math.max(0, supportWeight - 0.2);
  }

  const totalScore = contradictWeight + supportWeight;
  const usedEvidenceIds = [...contradictItems, ...supportItems].map((e) => e.id).filter(Boolean);

  // Rule: Conflicting Evidence / Fact-Check Disagreement / Superseding Official Notices -> UNVERIFIED + Human Review
  const weightDiff = Math.abs(contradictWeight - supportWeight);
  if (
    conflicts.hasFactCheckDisagreement ||
    conflicts.temporalConflict ||
    (contradictItems.length > 0 && supportItems.length > 0 && weightDiff < 0.30)
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "NEEDS_CONTEXT",
      confidence: 0.4,
      needsHumanReview: true,
      reasoning:
        conflicts.summary ||
        `Conflicting evidence detected across independent sources (${contradictItems.length} contradicting, ${supportItems.length} supporting). Human review required.`,
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Rule: Demonstrated Image Misattribution -> MISLEADING
  if (hasMisattributedMedia) {
    return {
      verdict: "MISLEADING",
      arbitrationCategory: "MISLEADING",
      confidence: Math.round(Math.min(0.85, Math.max(0.6, totalScore)) * 100) / 100,
      needsHumanReview: true,
      reasoning:
        "Forensic provenance indicates historical imagery was recycled with a contradicting election timeframe or attribution context.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Rule: Single Low-Credibility / Political / Anonymous Source Guardrail
  const dominantItems = contradictWeight > supportWeight ? contradictItems : supportItems;
  const dominantStats = contradictWeight > supportWeight ? contradictHostStats : supportHostStats;

  if (
    dominantStats.onlyLowOrPolitical &&
    dominantStats.independentCount <= 1 &&
    !dominantStats.hasOfficial &&
    !dominantStats.hasCredible
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.35,
      needsHumanReview: true,
      reasoning:
        "Insufficient authoritative corroboration: only a single low-authority, uncategorized, or partisan source addressed this claim; cannot establish SUPPORTED or CONTRADICTED without independent verification.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Rule: Single General Web News Source Guardrail (without Official or Fact-Check)
  if (
    dominantItems.length > 0 &&
    !dominantStats.hasOfficial &&
    !dominantStats.hasCredible &&
    dominantStats.independentCount < thresholds.minCredibleSourcesForConsensus
  ) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.42,
      needsHumanReview: true,
      reasoning:
        "Insufficient authoritative corroboration: a single general web report cannot reach deterministic consensus without a second independent credible source or official authority.",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Reproducible deterministic confidence computation
  const rawConfidence = Math.min(0.98, Math.max(0.1, totalScore));
  if (rawConfidence < thresholds.minConfidence || totalScore === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: Math.round(rawConfidence * 100) / 100,
      needsHumanReview: true,
      reasoning: `Insufficient authoritative evidence strength (${relevantEvidence.length} relevant retrieved source item(s)) to confirm or refute claim confidently.`,
      usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
      assessedEvidence,
      conflicts,
    };
  }

  // Contradiction Dominance -> CONTRADICTED
  if (contradictWeight > supportWeight) {
    const singleHostCap = contradictHostStats.independentCount >= 2 ? 0.96 : 0.86;
    const baseConf = Math.min(
      singleHostCap,
      Math.max(
        thresholds.minConfidence,
        contradictWeight + (factCheckContradicts.length > 0 || officialContradicts.length > 0 ? 0.15 : 0)
      )
    );
    const conflictPenalty = conflicts.hasConflict ? 0.85 : 1.0;
    const confidence = Math.round(baseConf * contradictHostStats.maxFresh * conflictPenalty * 100) / 100;

    const topDebunker =
      factCheckContradicts[0]?.sourceName ||
      officialContradicts[0]?.sourceName ||
      contradictItems[0]?.sourceName;
    const reasons = [];
    if (officialContradicts.length > 0) {
      reasons.push(`Contradicted by official election authority (${officialContradicts[0].sourceName})`);
    }
    if (factCheckContradicts.length > 0) {
      reasons.push(`Debunked by verified fact-checking organization (${factCheckContradicts[0].sourceName})`);
    }
    if (reasons.length === 0) {
      reasons.push(`Disproven across ${contradictHostStats.independentCount} independent source(s) including ${topDebunker || "credible reporting"}`);
    }

    return {
      verdict: "CONTRADICTED",
      arbitrationCategory: "FALSE",
      confidence,
      needsHumanReview: confidence < thresholds.highConfidence,
      reasoning: reasons.join(". ") + ".",
      usedEvidenceIds,
      assessedEvidence,
      conflicts,
    };
  }

  // Support Dominance -> SUPPORTED
  if (supportWeight > contradictWeight) {
    const singleHostCap = supportHostStats.independentCount >= 2 ? 0.96 : 0.86;
    const baseConf = Math.min(
      singleHostCap,
      Math.max(
        thresholds.minConfidence,
        supportWeight + (officialSupports.length > 0 || factCheckSupports.length > 0 ? 0.15 : 0)
      )
    );
    const conflictPenalty = conflicts.hasConflict ? 0.85 : 1.0;
    const confidence = Math.round(baseConf * supportHostStats.maxFresh * conflictPenalty * 100) / 100;

    const topSupporter =
      officialSupports[0]?.sourceName ||
      factCheckSupports[0]?.sourceName ||
      supportItems[0]?.sourceName;
    const reasons = [];
    if (officialSupports.length > 0) {
      reasons.push(`Directly corroborated by official directives from ${officialSupports[0].sourceName}`);
    }
    if (factCheckSupports.length > 0) {
      reasons.push(`Confirmed by verified fact-check analysis from ${factCheckSupports[0].sourceName}`);
    }
    if (supportHostStats.independentCount >= thresholds.minCredibleSourcesForConsensus) {
      reasons.push(`Corroborated across ${supportHostStats.independentCount} independent sources`);
    }
    if (reasons.length === 0) {
      reasons.push(`Supported by verified reporting from ${topSupporter || "established sources"}`);
    }

    return {
      verdict: "SUPPORTED",
      arbitrationCategory: "SUPPORTED",
      confidence,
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
    confidence: 0.4,
    needsHumanReview: true,
    reasoning: "Retrieved evidence was inconclusive or balanced without decisive entailment.",
    usedEvidenceIds: relevantEvidence.map((e) => e.id).filter(Boolean),
    assessedEvidence,
    conflicts,
  };
}

/**
 * Authoritative V2 Deterministic Arbitration Layer.
 * - LLM can supply structured passage-level entailment hints for ALREADY-RETRIEVED, RELEVANT passages
 *   that currently have neutral raw stance, plus human-readable explanation.
 * - LLM CANNOT override non-checkable status, invent citations, boost confidence, force MISLEADING on
 *   harmless old photos, or emit SUPPORTED/CONTRADICTED when deterministic arbitration requires UNVERIFIED.
 */
export function reconcileJudgementWithDeterministicScoring({
  llmJudgement,
  storedEvidence = [],
  checkable = true,
  imageFlags = [],
  claimText = "",
  entities = [],
  translationStatus = null,
}) {
  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      arbitrationCategory: "NOT_CHECKABLE",
      confidence: 1.0,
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

  const usableRetrieved = (storedEvidence || []).filter(isUsableEvidenceItem);
  if (usableRetrieved.length === 0) {
    return {
      verdict: "UNVERIFIED",
      arbitrationCategory: "UNVERIFIED",
      confidence: 0.0,
      reasoning:
        "No independently retrieved and verified source passages were available; forced to UNVERIFIED per evidence integrity policy.",
      usedEvidenceIds: [],
      rejectedEvidenceIds: rejectedIds,
      assessedEvidence: [],
      limitations: ["Zero retrieved usable sources."],
    };
  }

  // Merge strictly validated passage-level LLM entailment hints ONLY where retrieval & relevance permit
  const hintMap = new Map();
  for (const hint of llmJudgement?.evidenceAssessments || []) {
    if (hint?.evidenceId && (hint.stance === "SUPPORTS" || hint.stance === "CONTRADICTS" || hint.stance === "IRRELEVANT")) {
      hintMap.set(hint.evidenceId, hint.stance);
    }
  }

  const preAssessed = assessEvidenceSetForClaim({ text: claimText, entities }, usableRetrieved);
  const hydratedEvidence = usableRetrieved.map((ev, idx) => {
    const assessment = preAssessed[idx];
    const llmHint = ev.id ? hintMap.get(ev.id) : null;

    // Never allow LLM to upgrade an IRRELEVANT, UNAVAILABLE, or TOPIC_ONLY fact-check lead!
    if (
      llmHint &&
      assessment.relevanceStatus !== "IRRELEVANT" &&
      ev.rawJson?.factCheckMatch?.tier !== "TOPIC_ONLY" &&
      assessment.assessedStance === "NEUTRAL" &&
      (llmHint === "SUPPORTS" || llmHint === "CONTRADICTS")
    ) {
      return {
        ...ev,
        stance: llmHint,
      };
    }

    return ev;
  });

  // Authoritative Deterministic Arbitration
  const det = computeClaimScoreAndVerdict({
    text: claimText,
    entities,
    checkable,
    evidence: hydratedEvidence,
    imageFlags,
    translationStatus,
  });

  // Merge cited IDs constrained strictly to valid relevant IDs
  const relevantIdSet = new Set(
    (det.assessedEvidence || [])
      .filter((e) => e.relevanceStatus !== "IRRELEVANT" && e.assessedStance !== "IRRELEVANT")
      .map((e) => e.id)
      .filter(Boolean)
  );
  const safeCitedIds = validIds.filter((id) => relevantIdSet.has(id));
  const finalUsedIds =
    det.usedEvidenceIds.length > 0
      ? det.usedEvidenceIds
      : safeCitedIds;

  // Special case: True/mixed selective framing flagged by LLM (MISLEADING) when supporting+contradicting or relevant contextual evidence exists
  let finalVerdict = det.verdict;
  if (
    llmJudgement?.verdict === "MISLEADING" &&
    (det.verdict === "SUPPORTED" || det.verdict === "CONTRADICTED" || (det.verdict === "UNVERIFIED" && safeCitedIds.length > 0 && det.confidence >= 0.45))
  ) {
    finalVerdict = "MISLEADING";
  }

  // LLM explanation is appended ONLY as explanatory prose; verdict & confidence remain strictly deterministic!
  const llmText =
    llmJudgement?.reasoning &&
    finalVerdict === llmJudgement?.verdict &&
    !rejectedIds.length
      ? `${llmJudgement.reasoning} [Deterministic arbitration: ${det.reasoning}]`
      : det.reasoning;

  const limitations = Array.from(
    new Set([
      ...(llmJudgement?.limitations || []),
      ...((det.assessedEvidence || []).flatMap((e) => e.limitations || [])),
      ...(rejectedIds.length > 0
        ? [`Stripped ${rejectedIds.length} invalid/unretrieved evidence reference(s) from LLM output.`]
        : []),
    ])
  ).slice(0, 8);

  return {
    verdict: finalVerdict,
    arbitrationCategory: det.arbitrationCategory,
    confidence: det.confidence,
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

import { SCORING_CONFIG } from "../../config/scoring";
import { extractDomain, getSourceCredibility } from "../../config/sources";

const UNVERIFIED_RETRIEVAL_STATUSES = new Set([
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "LEGACY_UNVERIFIED",
  "DOMAIN_PROFILE",
]);

function isUsableEvidenceItem(item) {
  if (!item) return false;
  if (item.kind === "SOURCE_CREDIBILITY") {
    // Domain credibility flags only penalize explicitly unreliable/lookalike domains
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
  if (ageDays > 730) return 0.65; // > 2 years old
  if (ageDays > 365) return 0.8; // > 1 year old
  return 1.0;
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
 * based on weighted multi-source retrieved evidence signals.
 */
export function computeClaimScoreAndVerdict(input) {
  const config = {
    ...SCORING_CONFIG,
    ...input.customConfig,
    weights: { ...SCORING_CONFIG.weights, ...input.customConfig?.weights },
    thresholds: { ...SCORING_CONFIG.thresholds, ...input.customConfig?.thresholds },
  };

  const { weights, thresholds } = config;
  const { checkable, evidence = [], imageFlags = [] } = input;

  // 1. Hard Rule: Non-Checkable Claims (Opinions, Predictions, Hyperbole)
  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      confidence: 1.0,
      reasoning: "Statement identified as a subjective political opinion, rhetorical hyperbole, or future prediction rather than a verifiable factual claim.",
      usedEvidenceIds: [],
    };
  }

  // Filter out unretrieved leads and non-usable items so failed/unretrieved pages never count as proof
  const usableEvidence = (evidence || []).filter(isUsableEvidenceItem);

  // 2. Hard Rule: Zero Usable Evidence Found
  if (usableEvidence.length === 0) {
    return {
      verdict: "UNVERIFIED",
      confidence: 0.0,
      reasoning: "No independently retrieved and verified corroborating or refuting evidence could be confirmed across official election authorities, fact-checkers, or web sources.",
      usedEvidenceIds: [],
    };
  }

  // 3. Partition Evidence by Stance & Independent Publisher Host
  const contradictItems = [];
  const supportItems = [];
  const neutralItems = [];
  const seenContradictHosts = new Set();
  const seenSupportHosts = new Set();

  for (const item of usableEvidence) {
    const rawHost = item.actualHostname || extractDomain(item.url || item.sourceName || "");
    const countAsIndependent = item.isIndependent !== false;

    if (item.stance === "CONTRADICTS") {
      contradictItems.push(item);
      if (rawHost && countAsIndependent) seenContradictHosts.add(rawHost);
    } else if (item.stance === "SUPPORTS") {
      supportItems.push(item);
      if (rawHost && countAsIndependent) seenSupportHosts.add(rawHost);
    } else {
      neutralItems.push(item);
    }
  }

  if (contradictItems.length === 0 && supportItems.length === 0) {
    return {
      verdict: "UNVERIFIED",
      confidence: 0.2,
      reasoning: "Retrieved references contain neutral or background context without direct confirmation or refutation.",
      usedEvidenceIds: neutralItems.map((e) => e.id).filter(Boolean),
    };
  }

  // 4. Calculate Weighted Signal Accumulators (with authority, independence & freshness)
  let contradictWeight = 0;
  let supportWeight = 0;

  const uniqueWeightSum = (items, baseWeight) => {
    if (items.length === 0) return 0;
    let bestFactor = 0;
    let independentCount = 0;
    const seen = new Set();

    for (const item of items) {
      const host = item.actualHostname || extractDomain(item.url || item.sourceName || "");
      if (item.isIndependent === false || (host && seen.has(host))) continue;
      if (host) seen.add(host);
      independentCount++;
      const fresh = getFreshnessMultiplier(item.publicationTimestamp);
      bestFactor = Math.max(bestFactor, fresh);
    }

    if (independentCount === 0) {
      // At least 1 item present with isIndependent explicitly false -> heavily discounted
      bestFactor = 0.5;
      independentCount = 1;
    }

    return Math.min(1.0, independentCount * 0.7 * bestFactor) * baseWeight;
  };

  const factCheckContradicts = contradictItems.filter((e) => e.kind === "FACT_CHECK");
  const factCheckSupports = supportItems.filter((e) => e.kind === "FACT_CHECK");
  contradictWeight += uniqueWeightSum(factCheckContradicts, weights.matchingFactCheck);
  supportWeight += uniqueWeightSum(factCheckSupports, weights.matchingFactCheck);

  const officialContradicts = contradictItems.filter((e) => e.kind === "OFFICIAL");
  const officialSupports = supportItems.filter((e) => e.kind === "OFFICIAL");
  contradictWeight += uniqueWeightSum(officialContradicts, weights.officialSource);
  supportWeight += uniqueWeightSum(officialSupports, weights.officialSource);

  contradictWeight += Math.min(1.0, seenContradictHosts.size * 0.4) * weights.independentCredibleAgreement;
  supportWeight += Math.min(1.0, seenSupportHosts.size * 0.4) * weights.independentCredibleAgreement;

  const sourceCredContradicts = contradictItems.filter((e) => e.kind === "SOURCE_CREDIBILITY");
  contradictWeight += Math.min(1.0, sourceCredContradicts.length) * weights.sourceCredibility;

  const hasRecycledMedia = imageFlags.some(
    (f) => f.toLowerCase().includes("recycled") || f.toLowerCase().includes("older than")
  );
  if (hasRecycledMedia) {
    contradictWeight += weights.imageForensicsPenalty;
    supportWeight = Math.max(0, supportWeight - 0.2);
  }

  const totalScore = contradictWeight + supportWeight;
  const usedEvidenceIds = [...contradictItems, ...supportItems].map((e) => e.id).filter(Boolean);

  // 5. Conflicting Evidence Check
  const isConflicting =
    contradictItems.length > 0 &&
    supportItems.length > 0 &&
    Math.abs(contradictWeight - supportWeight) < 0.25;

  if (isConflicting) {
    return {
      verdict: "UNVERIFIED",
      confidence: 0.4,
      reasoning: `Conflicting evidence detected across sources (${contradictItems.length} contradicting, ${supportItems.length} supporting). Human review required to resolve factual dispute.`,
      usedEvidenceIds,
    };
  }

  if (hasRecycledMedia) {
    return {
      verdict: "MISLEADING",
      confidence: Math.round(Math.min(0.85, Math.max(0.6, totalScore)) * 100) / 100,
      reasoning: "Forensic analysis established that historical imagery has been recycled and re-attributed to this election cycle without factual context.",
      usedEvidenceIds,
    };
  }

  // 6. Low Confidence / Insufficient Corroboration Fallback
  const rawConfidence = Math.min(0.99, Math.max(0.1, totalScore));

  if (rawConfidence < thresholds.minConfidence || totalScore === 0) {
    return {
      verdict: "UNVERIFIED",
      confidence: Math.round(rawConfidence * 100) / 100,
      reasoning: `Insufficient authoritative evidence found to verify or refute this claim with certainty (${usableEvidence.length} usable retrieved source item(s), lacking official or certified fact-check corroboration).`,
      usedEvidenceIds: usableEvidence.map((e) => e.id).filter(Boolean),
    };
  }

  // 7. Contradiction Dominance
  if (contradictWeight > supportWeight) {
    const confidence =
      Math.round(
        Math.min(
          0.98,
          Math.max(
            thresholds.minConfidence,
            contradictWeight + (factCheckContradicts.length > 0 || officialContradicts.length > 0 ? 0.2 : 0)
          )
        ) * 100
      ) / 100;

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
      reasons.push(`Disproven by independent reporting from ${topDebunker || "credible sources"}`);
    }

    return {
      verdict: "CONTRADICTED",
      confidence,
      reasoning: reasons.join(". ") + ".",
      usedEvidenceIds,
    };
  }

  // 8. Support Dominance
  if (supportWeight > contradictWeight) {
    const webSupports = supportItems.filter((e) => e.kind === "WEB");
    const confidence =
      Math.round(
        Math.min(
          0.98,
          Math.max(
            thresholds.minConfidence,
            supportWeight + (officialSupports.length > 0 || factCheckSupports.length > 0 ? 0.2 : 0)
          )
        ) * 100
      ) / 100;

    const topSupporter =
      officialSupports[0]?.sourceName ||
      factCheckSupports[0]?.sourceName ||
      supportItems[0]?.sourceName;
    const reasons = [];

    if (officialSupports.length > 0) {
      reasons.push(`Directly corroborated by official election directives from ${officialSupports[0].sourceName}`);
    }
    if (factCheckSupports.length > 0) {
      reasons.push(`Confirmed by verified fact-checking analysis from ${factCheckSupports[0].sourceName}`);
    }
    if (webSupports.length >= thresholds.minCredibleSourcesForConsensus) {
      reasons.push(`Corroborated across ${seenSupportHosts.size} independent credible sources`);
    }
    if (reasons.length === 0) {
      reasons.push(`Supported by reported context from ${topSupporter || "established sources"}`);
    }

    return {
      verdict: "SUPPORTED",
      confidence,
      reasoning: reasons.join(". ") + ".",
      usedEvidenceIds,
    };
  }

  return {
    verdict: "UNVERIFIED",
    confidence: 0.4,
    reasoning: "Retrieved evidence was inconclusive or did not contain definitive corroboration or refutation.",
    usedEvidenceIds: usableEvidence.map((e) => e.id).filter(Boolean),
  };
}

/**
 * Reconciles LLM judgement output with validated database Evidence IDs and deterministic scoring bounds.
 * Ensures live pipeline judgements NEVER exceed evidence-backed confidence, reject hallucinated IDs,
 * enforce UNVERIFIED when usable retrieved evidence is absent, and preserve source conflicts.
 */
export function reconcileJudgementWithDeterministicScoring({
  llmJudgement,
  storedEvidence = [],
  checkable = true,
  imageFlags = [],
  claimText = "",
}) {
  if (!checkable) {
    return {
      verdict: "NOT_CHECKABLE",
      confidence: 1.0,
      reasoning:
        llmJudgement?.reasoning ||
        "Statement identified as a subjective political opinion or future prediction rather than a verifiable factual claim.",
      usedEvidenceIds: [],
      rejectedEvidenceIds: [],
    };
  }

  const { validIds, rejectedIds } = validateReturnedEvidenceIds(
    llmJudgement?.usedEvidenceIds || [],
    storedEvidence
  );

  // Filter strictly to usable retrieved evidence (never unretrieved snippets)
  const usableRetrieved = storedEvidence.filter(isUsableEvidenceItem);
  const retrievedIds = new Set(usableRetrieved.map((e) => e.id));
  const citedUsable = usableRetrieved.filter((e) => validIds.includes(e.id));

  if (usableRetrieved.length === 0) {
    return {
      verdict: "UNVERIFIED",
      confidence: 0.0,
      reasoning:
        "No independently retrieved and verified source passages were available; forced to UNVERIFIED per evidence integrity policy.",
      usedEvidenceIds: [],
      rejectedEvidenceIds: rejectedIds,
    };
  }

  // Run deterministic scoring baseline on retrieved evidence
  const detAll = computeClaimScoreAndVerdict({
    text: claimText,
    checkable,
    evidence: usableRetrieved,
    imageFlags,
  });

  // Preserve conflict detection whenever both supporting and contradicting evidence exist
  if (detAll.verdict === "UNVERIFIED" && detAll.reasoning.includes("Conflicting evidence")) {
    return {
      verdict: "UNVERIFIED",
      confidence: detAll.confidence,
      reasoning: detAll.reasoning,
      usedEvidenceIds: detAll.usedEvidenceIds.length > 0 ? detAll.usedEvidenceIds : validIds,
      rejectedEvidenceIds: rejectedIds,
    };
  }

  const hasRecycledFlag = imageFlags.some(
    (f) => f.toLowerCase().includes("recycled") || f.toLowerCase().includes("older than")
  );
  if (hasRecycledFlag && detAll.verdict === "MISLEADING") {
    return {
      verdict: "MISLEADING",
      confidence: Math.min(detAll.confidence, Number(llmJudgement?.confidence ?? detAll.confidence)),
      reasoning: llmJudgement?.reasoning ? `${llmJudgement.reasoning} (${detAll.reasoning})` : detAll.reasoning,
      usedEvidenceIds: validIds.length > 0 ? validIds.filter((id) => retrievedIds.has(id)) : detAll.usedEvidenceIds,
      rejectedEvidenceIds: rejectedIds,
    };
  }

  // If LLM cited specific usable retrieved items (even if web discovery stance was NEUTRAL),
  // calculate conservative deterministic cap based on authority + independence + freshness of cited set
  const activeSet = citedUsable.length > 0 ? citedUsable : usableRetrieved;
  const uniqueHosts = new Set();
  let hasOfficial = false;
  let hasCredible = false;
  let maxFresh = 0;

  for (const item of activeSet) {
    const host = item.actualHostname || extractDomain(item.url || item.sourceName || "");
    const cred = getSourceCredibility(host);
    const authority = item.sourceAuthority || cred.tier;
    if (host && item.isIndependent !== false) uniqueHosts.add(host);
    if (item.kind === "OFFICIAL" || authority === "OFFICIAL") hasOfficial = true;
    if (item.kind === "FACT_CHECK" || authority === "CREDIBLE") hasCredible = true;
    maxFresh = Math.max(maxFresh, getFreshnessMultiplier(item.publicationTimestamp));
  }

  let detCap = 0.0;
  if (hasOfficial || hasCredible) {
    detCap = uniqueHosts.size >= 2 ? 0.96 : 0.86;
  } else if (uniqueHosts.size >= 2) {
    detCap = 0.72;
  } else if (uniqueHosts.size === 1) {
    // Single isolated general web source -> weak evidence, cannot produce high confidence
    detCap = 0.42;
  }

  detCap = Math.round(detCap * maxFresh * 100) / 100;

  // If no valid retrieved IDs were cited AND deterministic signals couldn't reach verdict threshold
  const validatedUsableIds = validIds.filter((id) => retrievedIds.has(id));
  if (validatedUsableIds.length === 0 && detAll.verdict === "UNVERIFIED") {
    return {
      verdict: "UNVERIFIED",
      confidence: Math.min(detCap, 0.35),
      reasoning:
        rejectedIds.length > 0
          ? "LLM cited invalid or unretrieved evidence references; defaulted to UNVERIFIED."
          : detAll.reasoning,
      usedEvidenceIds: detAll.usedEvidenceIds,
      rejectedEvidenceIds: rejectedIds,
    };
  }

  const llmVerdict = llmJudgement?.verdict || detAll.verdict;
  const llmConf = Number.isFinite(Number(llmJudgement?.confidence)) ? Number(llmJudgement.confidence) : detAll.confidence;

  // Use conservative minimum between LLM confidence and deterministic host/authority ceiling
  const deterministicCeiling = detCap > 0 ? detCap : detAll.confidence;
  const boundedConfidence = Math.round(Math.min(llmConf, deterministicCeiling) * 100) / 100;

  if (boundedConfidence < SCORING_CONFIG.thresholds.minConfidence || llmVerdict === "UNVERIFIED") {
    return {
      verdict: "UNVERIFIED",
      confidence: boundedConfidence,
      reasoning:
        llmJudgement?.reasoning ||
        "Available evidence strength fell below conservative confidence threshold (0.45); routed to human review.",
      usedEvidenceIds: validatedUsableIds.length > 0 ? validatedUsableIds : detAll.usedEvidenceIds,
      rejectedEvidenceIds: rejectedIds,
    };
  }

  return {
    verdict: llmVerdict,
    confidence: boundedConfidence,
    reasoning: llmJudgement?.reasoning || detAll.reasoning,
    usedEvidenceIds: validatedUsableIds.length > 0 ? validatedUsableIds : detAll.usedEvidenceIds,
    rejectedEvidenceIds: rejectedIds,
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
      summaryText: "No verifiable claims could be extracted from the submission.",
      totalClaimsCount: 0,
      checkableClaimsCount: 0,
      verdictCounts,
    };
  }

  if (checkableClaimsCount === 0) {
    return {
      summaryVerdict: "NOT_CHECKABLE",
      overallConfidence: 1.0,
      summaryText: "All statements in this submission represent non-factual opinions, predictions, or personal commentary.",
      totalClaimsCount,
      checkableClaimsCount,
      verdictCounts,
    };
  }

  const totalConf = checkableClaims.reduce((sum, c) => {
    const val = c.confidence !== undefined ? c.confidence : (c.aiConfidence ?? 0.0);
    return sum + (isNaN(val) ? 0 : val);
  }, 0);
  const overallConfidence = Math.round((totalConf / checkableClaimsCount) * 100) / 100;

  let summaryVerdict = "UNVERIFIED";
  let summaryText = "";

  if (verdictCounts.CONTRADICTED > 0) {
    if (verdictCounts.SUPPORTED > 0 || verdictCounts.MISLEADING > 0) {
      summaryVerdict = "MISLEADING";
      summaryText = `Submission contains a mixture of disproven claims (${verdictCounts.CONTRADICTED}) and partially corroborated context. Readers are cautioned against misleading framing.`;
    } else {
      summaryVerdict = "CONTRADICTED";
      summaryText = `Core claim(s) disproven by official election authorities or certified fact-checkers (${verdictCounts.CONTRADICTED} contradicted claim(s)).`;
    }
  } else if (verdictCounts.MISLEADING > 0) {
    summaryVerdict = "MISLEADING";
    summaryText = `Submission contains misleading statements or recycled media lacking necessary context (${verdictCounts.MISLEADING} misleading claim(s)).`;
  } else if (verdictCounts.SUPPORTED > 0 && verdictCounts.UNVERIFIED === 0) {
    summaryVerdict = "SUPPORTED";
    summaryText = `All checkable claims confirmed accurate and corroborated by official guidelines or credible reporting (${verdictCounts.SUPPORTED} supported claim(s)).`;
  } else if (verdictCounts.SUPPORTED > 0) {
    summaryVerdict = "SUPPORTED";
    summaryText = `Key claims corroborated by available evidence (${verdictCounts.SUPPORTED} supported, ${verdictCounts.UNVERIFIED} unverified).`;
  } else {
    summaryVerdict = "UNVERIFIED";
    summaryText = "Insufficient public evidence available to independently verify or disprove the extracted claims.";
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

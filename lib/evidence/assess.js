import { extractDomain, getSourceCredibility } from "../../config/sources";

export const V21_EVIDENCE_STATES = [
  "DISCOVERED_UNRETRIEVED",
  "RETRIEVED",
  "EXTRACTION_FAILED",
  "IRRELEVANT",
  "RELEVANT",
  "SUPPORTS",
  "CONTRADICTS",
  "NEUTRAL",
  "CONFLICTED",
  "UNAVAILABLE",
];

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "have", "has", "was", "were",
  "are", "been", "being", "will", "would", "could", "should", "can", "into", "about",
  "under", "only", "more", "most", "some", "such", "than", "then", "when", "where",
  "which", "what", "who", "whom", "their", "there", "these", "those", "claim", "claimed",
  "viral", "social", "media", "post", "message", "said", "says", "india", "indian",
  "announced", "clarified", "stated", "report", "reports",
]);

const INDIAN_STATES_AND_UT = [
  "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chhattisgarh", "goa", "gujarat",
  "haryana", "himachal pradesh", "jharkhand", "karnataka", "kerala", "madhya pradesh",
  "maharashtra", "manipur", "meghalaya", "mizoram", "nagaland", "odisha", "punjab",
  "rajasthan", "sikkim", "tamil nadu", "telangana", "tripura", "uttar pradesh",
  "uttarakhand", "west bengal", "delhi", "jammu and kashmir", "ladakh", "chandigarh",
  "puducherry", "lucknow", "mumbai", "kolkata", "chennai", "patna", "bhopal", "jaipur",
  "surat", "varanasi", "nagpur", "amritsar", "ludhiana", "bengaluru", "hyderabad",
];

const ELECTION_TYPES = [
  "lok sabha",
  "vidhan sabha",
  "assembly",
  "panchayat",
  "municipal",
  "corporation",
  "rajya sabha",
  "by-election",
  "bypoll",
];

const UNRETRIEVED_STATUSES = new Set([
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "EXTRACTION_FAILED",
  "LEGACY_UNVERIFIED",
  "DOMAIN_PROFILE",
]);

const NEGATION_TOKENS_RE =
  /\b(not|no|never|neither|nor|cannot|can't|couldn't|wouldn't|didn't|doesn't|don't|without|barred|banned|prohibited|refused|denied|unable|zero)\b/gi;

const DOUBLE_NEGATIVE_EXCEPTIONS_RE =
  /\b(not impossible|not untrue|not incorrect|not unlikely|never denied|did not deny|cannot disagree|not without)\b/gi;

const PROPOSED_MODALITY_RE =
  /\b(proposed|proposal|draft|under consideration|considering|recommendation|recommended|may be introduced|pilot study|panel suggested|consultation paper)\b/i;

const IMPLEMENTED_CLAIM_RE =
  /\b(implemented|mandatory|compulsory|enforced|now barred|already cancelled|officially banned|comes into effect|nationwide rule)\b/i;

const CONDITIONAL_RE =
  /\b(if|provided that|subject to|only when|unless|in case of|would only apply)\b/i;

const RUMOR_ATTRIBUTION_PATTERN =
  /\b(viral\s+(?:claim|message|video|post)|social media users claim|claims circulating|allegedly|rumours? claim|netizens shared|opposition alleges|party spokesperson alleged|unconfirmed reports)\b/i;

const EXPLICIT_REFUTATION_PATTERN =
  /\b(is false|are false|is fake|completely false|baseless|debunked|misleading|out of context|clarified that .* not|did not cancel|was not cancelled|not cancelled|unfounded|falsely claimed|doctored|fabricated)\b/i;

const EXPLICIT_CONFIRMATION_PATTERN =
  /\b(officially announced|eci notified|notification states|order confirms|confirmed that|is verified|accurate|supreme court ruled|supreme court struck down|official schedule|gazette notification|clarifies that|announced cancellation|polling cancelled)\b/i;

const DISTORTION_CONTEXT_PATTERN =
  /\b(misleading|out of context|omitted|selectively quoted|selective quote|partially true|partly false|half-truth|missing context|manipulated caption|unrelated old|falsely linked|misattributed)\b/i;

function normalizeEnglishStem(token) {
  let t = token.toLowerCase();
  if (t.length <= 4) return t;
  if (t.endsWith("ies") && t.length > 5) return `${t.slice(0, -3)}y`;
  if (t.endsWith("ing") && t.length > 6) return t.slice(0, -3);
  if (t.endsWith("ed") && t.length > 5) return t.slice(0, -2);
  if (t.endsWith("es") && t.length > 5) return t.slice(0, -2);
  if (t.endsWith("s") && !t.endsWith("ss") && t.length > 4) return t.slice(0, -1);
  return t;
}

export function tokenizeSignificantWords(text = "") {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map(normalizeEnglishStem);
}

export function extractYears(text = "") {
  return Array.from(new Set(String(text || "").match(/\b(?:19|20)\d{2}\b/g) || []));
}

export function extractDates(text = "") {
  const raw = String(text || "");
  const matches =
    raw.match(
      /\b(?:\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2})(?:,?\s*(?:19|20)\d{2})?|\b\d{4}-\d{2}-\d{2}\b/gi
    ) || [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase().trim())));
}

export function extractQuantities(text = "") {
  return Array.from(
    new Set(
      (String(text || "").match(/\b\d+(?:[.,]\d+)?%?\b/g) || [])
        .map((n) => n.replace(/,/g, ""))
        .filter((n) => !/^(19|20)\d{2}$/.test(n))
    )
  );
}

export function extractPhases(text = "") {
  const matches = String(text || "").toLowerCase().match(/\bphase\s*[-\s]?\d+\b/g) || [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, " ").trim())));
}

export function extractElectionTypes(text = "") {
  const clean = String(text || "").toLowerCase();
  return ELECTION_TYPES.filter((t) => clean.includes(t));
}

export function extractJurisdictions(text = "") {
  const clean = String(text || "").toLowerCase();
  const hits = [];
  for (const place of INDIAN_STATES_AND_UT) {
    if (clean.includes(place)) hits.push(place);
  }
  if (clean.includes("india") || clean.includes("eci") || clean.includes("lok sabha")) {
    hits.push("india");
  }
  return Array.from(new Set(hits));
}

/**
 * Extracts proper-noun candidate/person/entity tokens to avoid confusing similarly named figures
 * (e.g. Rajesh Sharma vs Ramesh Sharma, or Candidate X vs Candidate Y).
 */
export function extractProperNames(text = "") {
  const matches =
    String(text || "").match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){1,2}\b/g) || [];
  const institutionalSuffixOrWord =
    /\b(Act|Commission|Court|Bureau|Sabha|Code|Check|News|Live|India|Council|Board|Department|Ministry|Gazette|Tribunal|Authority|Handbook|Report|Unit|Pradesh|Bengal|Nadu|Delhi|Order|Benchmark|Constitution|Rule|Rules|Portal|Notification|Section|Booth|Party)\b/;
  const blacklist = new Set([
    "Election Commission",
    "Supreme Court",
    "Press Information",
    "Information Bureau",
    "Chief Electoral",
    "Model Code",
    "Lok Sabha",
    "Vidhan Sabha",
    "Rajya Sabha",
    "Voter Card",
    "Fact Check",
    "Alt News",
    "New Delhi",
  ]);
  return Array.from(
    new Set(matches.filter((m) => !blacklist.has(m) && !institutionalSuffixOrWord.test(m)))
  );
}

export function computeEffectivePolarity(text = "") {
  const str = String(text || "");
  const rawNegs = (str.match(NEGATION_TOKENS_RE) || []).length;
  const dblNegs = (str.match(DOUBLE_NEGATIVE_EXCEPTIONS_RE) || []).length;
  const effectiveNegCount = Math.max(0, rawNegs - dblNegs * 2);
  // Even negation count yields affirmative polarity (+1); odd yields negative (-1)
  return {
    negationCount: rawNegs,
    doubleNegativeCount: dblNegs,
    isNegated: effectiveNegCount % 2 === 1,
    polarity: effectiveNegCount % 2 === 1 ? -1 : 1,
  };
}

/**
 * Extracts structured proposition elements from a claim or text span for V2.1 entailment matching.
 */
export function extractClaimProposition(claimInput) {
  const text = typeof claimInput === "string" ? claimInput : claimInput?.text || "";
  const explicitEntities =
    typeof claimInput === "object" && Array.isArray(claimInput?.entities)
      ? claimInput.entities
      : [];

  const polarity = computeEffectivePolarity(text);
  const modality = /satire|parody|joke|april fools/i.test(text)
    ? "SATIRE"
    : PROPOSED_MODALITY_RE.test(text)
    ? "PROPOSED"
    : CONDITIONAL_RE.test(text)
    ? "CONDITIONAL"
    : RUMOR_ATTRIBUTION_PATTERN.test(text)
    ? "REPORTED_ALLEGATION"
    : "DEFINITIVE";

  return {
    text,
    subject: typeof claimInput === "object" ? claimInput?.subject || null : null,
    predicate: typeof claimInput === "object" ? claimInput?.predicate || null : null,
    object: typeof claimInput === "object" ? claimInput?.object || null : null,
    entities: Array.from(new Set([...explicitEntities, ...extractProperNames(text)])),
    properNames: extractProperNames(text),
    locations: extractJurisdictions(text),
    years: extractYears(text),
    dates: extractDates(text),
    numbers: extractQuantities(text),
    phases: extractPhases(text),
    electionTypes: extractElectionTypes(text),
    quantifiers: Array.from(new Set((text.toLowerCase().match(/\b(all|every|only|any|none|mandatory|always|never)\b/g) || []))),
    negation: polarity,
    modality,
    isImplementedClaim: IMPLEMENTED_CLAIM_RE.test(text),
    tokens: tokenizeSignificantWords(text),
  };
}

/**
 * Generates normalized 3-word shingles for syndicated/wire copy detection.
 */
export function buildShingles(text = "") {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < 3) return new Set(words);
  const shingles = new Set();
  for (let i = 0; i <= words.length - 3; i++) {
    shingles.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  return shingles;
}

export function jaccardSimilarity(setA, setB) {
  if (!setA || !setB || setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Compares claim proposition elements against headline + exact passage to detect
 * mismatches, reversals, modality gaps, and headline-vs-body contradictions.
 */
export function comparePropositionToPassage(propInput, evidenceItem) {
  const prop = propInput?.tokens ? propInput : extractClaimProposition(propInput);
  const headline = String(evidenceItem?.title || "").trim();
  const body = String(evidenceItem?.exactPassage || evidenceItem?.snippet || "").trim();
  const combined = `${headline} ${body}`.trim();
  const combinedLower = combined.toLowerCase();

  // Headline vs Body check: sensational headline without negation vs body with explicit refutation
  const headlinePol = headline ? computeEffectivePolarity(headline) : null;
  const bodyPol = body ? computeEffectivePolarity(body) : null;
  const headlineContradictsBody = Boolean(
    headline &&
      body.length >= 25 &&
      headlinePol &&
      bodyPol &&
      headlinePol.polarity !== bodyPol.polarity &&
      EXPLICIT_REFUTATION_PATTERN.test(body)
  );

  // Person / proper name check: if claim names candidate "Rajesh Sharma" and passage names only "Ramesh Sharma"
  const evNames = extractProperNames(combined);
  let properNameMismatch = false;
  if (prop.properNames.length > 0 && evNames.length > 0) {
    const anyNameMatches = prop.properNames.some((n) =>
      evNames.some((en) => en.toLowerCase() === n.toLowerCase())
    );
    if (!anyNameMatches) {
      properNameMismatch = true;
    }
  }

  // Phase mismatch (e.g. Phase 1 vs Phase 3)
  const evPhases = extractPhases(combined);
  const phaseMismatch =
    prop.phases.length > 0 &&
    evPhases.length > 0 &&
    !prop.phases.some((p) => evPhases.includes(p));

  // Election type mismatch (e.g. Lok Sabha vs Panchayat)
  const evElectionTypes = extractElectionTypes(combined);
  const electionTypeMismatch =
    prop.electionTypes.length > 0 &&
    evElectionTypes.length > 0 &&
    !prop.electionTypes.some((t) => evElectionTypes.includes(t));

  // Date & Year check
  const evYears = extractYears(`${combined} ${evidenceItem?.publicationTimestamp || evidenceItem?.publicationDate || ""}`);
  const yearMismatch =
    prop.years.length > 0 && evYears.length > 0 && !prop.years.some((y) => evYears.includes(y));

  const evDates = extractDates(combined);
  const dateMismatch =
    prop.dates.length > 0 && evDates.length > 0 && !prop.dates.some((d) => evDates.includes(d));

  // Quantity / numerical check
  const evNumbers = extractQuantities(combined);
  const numericalMismatch =
    prop.numbers.length > 0 && evNumbers.length > 0 && !prop.numbers.some((n) => evNumbers.includes(n));

  // Jurisdiction / location check
  const claimPlaces = prop.locations.filter((p) => p !== "india");
  const evPlaces = extractJurisdictions(combined);
  const jurisdictionMismatch =
    claimPlaces.length > 0 &&
    evPlaces.length > 0 &&
    !claimPlaces.some((p) => evPlaces.includes(p)) &&
    !evPlaces.includes("india");

  // Modality: claim asserts implemented mandatory rule while passage only discusses a proposal/draft
  const passageIsProposalOnly = PROPOSED_MODALITY_RE.test(body || combined);
  const proposedVsImplementedMismatch = prop.isImplementedClaim && passageIsProposalOnly && !EXPLICIT_CONFIRMATION_PATTERN.test(body);

  // Allegation vs confirmed finding
  const passageIsRumourOrAllegationOnly =
    RUMOR_ATTRIBUTION_PATTERN.test(body || combined) &&
    !EXPLICIT_REFUTATION_PATTERN.test(body || combined) &&
    !EXPLICIT_CONFIRMATION_PATTERN.test(body || combined);

  // Polarity comparison on the passage itself (ignoring deceptive headline!)
  const targetForPolarity = body.length >= 25 ? body : combined;
  const passagePol = computeEffectivePolarity(targetForPolarity);
  const polarityOpposite = prop.negation.polarity !== passagePol.polarity;
  const passageDistortion = DISTORTION_CONTEXT_PATTERN.test(combinedLower);

  return {
    headlineContradictsBody,
    properNameMismatch,
    phaseMismatch,
    electionTypeMismatch,
    yearMismatch,
    dateMismatch,
    numericalMismatch,
    jurisdictionMismatch,
    proposedVsImplementedMismatch,
    passageIsRumourOrAllegationOnly,
    polarityOpposite,
    passageDistortion,
    evYears,
    evDates,
    evNumbers,
    evPlaces,
    evPhases,
  };
}

/**
 * Assesses semantic relevance of an evidence passage to a specific claim.
 * Explicitly separates topic overlap from proposition relevance and logs mismatches.
 */
export function assessSemanticRelevance(claimInput, evidenceItem) {
  const prop = extractClaimProposition(claimInput);
  const claimText = prop.text;

  const retrievalStatus = evidenceItem?.retrievalStatus || "DISCOVERED_UNRETRIEVED";
  if (UNRETRIEVED_STATUSES.has(retrievalStatus)) {
    return {
      extractionStatus: retrievalStatus === "EXTRACTION_FAILED" ? "FAILED" : "UNAVAILABLE",
      relevanceStatus: "UNASSESSED",
      relevanceScore: 0,
      jurisdictionMatch: null,
      temporalMatch: null,
      propositionComparison: null,
      limitations: ["Evidence page could not be retrieved cleanly; discovery metadata only."],
      reason: "Discovery lead only — page not retrieved.",
    };
  }

  const passage = String(
    evidenceItem?.exactPassage || evidenceItem?.snippet || evidenceItem?.title || ""
  ).trim();

  if (!claimText.trim() && passage.length === 0 && (evidenceItem?.stance === "SUPPORTS" || evidenceItem?.stance === "CONTRADICTS")) {
    return {
      extractionStatus: "PARTIAL",
      relevanceStatus: "RELEVANT",
      relevanceScore: 0.7,
      jurisdictionMatch: null,
      temporalMatch: evidenceItem?.publicationTimestamp
        ? new Date().getUTCFullYear() - new Date(evidenceItem.publicationTimestamp).getUTCFullYear() <= 2
        : null,
      propositionComparison: null,
      limitations: ["Assessed without comparison claim text; using retrieved passage metadata only."],
      reason: "Retrieved passage accepted without claim text comparison.",
    };
  }

  if (passage.length < 20) {
    return {
      extractionStatus: "EMPTY",
      relevanceStatus: "IRRELEVANT",
      relevanceScore: 0,
      jurisdictionMatch: null,
      temporalMatch: null,
      propositionComparison: null,
      limitations: ["Retrieved page yielded insufficient readable passage text."],
      reason: "Extracted passage is too short to assess proposition relevance.",
    };
  }

  const extractionStatus =
    evidenceItem?.exactPassage && evidenceItem.exactPassage.trim().length >= 35
      ? "EXTRACTED"
      : "PARTIAL";

  const comp = comparePropositionToPassage(prop, evidenceItem);

  const claimTokens = new Set(prop.tokens);
  const combinedLower = `${String(evidenceItem?.title || "").toLowerCase()} ${passage.toLowerCase()}`;
  const passageTokens = new Set(tokenizeSignificantWords(combinedLower));

  let overlapCount = 0;
  for (const tok of claimTokens) {
    if (passageTokens.has(tok)) overlapCount++;
  }
  const lexicalRecall = claimTokens.size > 0 ? overlapCount / claimTokens.size : 0;

  const matchedEntities = prop.entities.filter((ent) =>
    combinedLower.includes(String(ent || "").toLowerCase())
  );
  const entityScore =
    prop.entities.length > 0 ? matchedEntities.length / prop.entities.length : lexicalRecall;

  let temporalMatch = null;
  if (comp.yearMismatch || comp.dateMismatch) {
    temporalMatch = false;
  } else if (prop.years.length > 0 && comp.evYears.length > 0) {
    temporalMatch = true;
  } else if (evidenceItem?.publicationTimestamp) {
    const pubYear = new Date(evidenceItem.publicationTimestamp).getUTCFullYear();
    temporalMatch = new Date().getUTCFullYear() - pubYear <= 2;
  }

  let jurisdictionMatch = null;
  if (comp.jurisdictionMismatch) {
    jurisdictionMatch = false;
  } else if (prop.locations.length > 0 || comp.evPlaces.includes("india")) {
    jurisdictionMatch = true;
  }

  const numMatched = prop.numbers.length > 0 && prop.numbers.some((n) => comp.evNumbers.includes(n));
  const fcMatchScore = evidenceItem?.rawJson?.factCheckMatch?.score;

  const entityLowerSet = new Set(prop.entities.map((e) => String(e || "").toLowerCase()));
  const nonEntityTokens = Array.from(claimTokens).filter((t) => !entityLowerSet.has(t));
  const nonEntityMatched = nonEntityTokens.filter((t) => passageTokens.has(t)).length;
  const nonEntityRecall = nonEntityTokens.length > 0 ? nonEntityMatched / nonEntityTokens.length : lexicalRecall;

  let rawScore =
    lexicalRecall * 0.55 +
    entityScore * 0.30 +
    (numMatched ? 0.15 : 0);

  // Guard: matching ONLY organization/city entities without matching action/predicate words cannot verify a specific event
  if (nonEntityTokens.length > 0 && nonEntityMatched === 0) {
    rawScore = Math.min(rawScore, 0.21);
  } else if (nonEntityTokens.length >= 2 && nonEntityRecall < 0.34 && /form 6|voter registration/i.test(combinedLower) && !/form 6|registration|enroll/i.test(claimText)) {
    rawScore = Math.min(rawScore, 0.20);
  }

  if (comp.yearMismatch) rawScore -= 0.35;
  if (comp.dateMismatch) rawScore -= 0.25;
  if (comp.jurisdictionMismatch) rawScore -= 0.30;
  if (comp.phaseMismatch) rawScore -= 0.30;
  if (comp.electionTypeMismatch) rawScore -= 0.25;
  if (comp.properNameMismatch) rawScore -= 0.35;

  if (typeof fcMatchScore === "number") {
    rawScore = Math.max(rawScore, fcMatchScore);
  }

  const isGenericCompendium =
    /compendium of instructions|important instructions|general election guidelines|form 6/i.test(
      combinedLower
    ) && lexicalRecall < 0.25;
  if (isGenericCompendium) {
    rawScore = Math.min(rawScore, 0.18);
  }

  const relevanceScore = Math.max(0, Math.min(1, Math.round(rawScore * 100) / 100));

  let relevanceStatus = "IRRELEVANT";
  if (relevanceScore >= 0.58 && !comp.properNameMismatch && !comp.yearMismatch && !comp.jurisdictionMismatch) {
    relevanceStatus = "HIGHLY_RELEVANT";
  } else if (relevanceScore >= 0.34) {
    relevanceStatus = "RELEVANT";
  } else if (relevanceScore >= 0.22) {
    relevanceStatus = "PARTIALLY_RELEVANT";
  }

  const limitations = [];
  if (extractionStatus === "PARTIAL") limitations.push("Only short snippet/partial passage available.");
  if (comp.yearMismatch) limitations.push(`Election year mismatch (${prop.years.join(", ")} vs ${comp.evYears.join(", ")}).`);
  if (comp.dateMismatch) limitations.push(`Date mismatch (${prop.dates.join(", ")} vs ${comp.evDates.join(", ")}).`);
  if (comp.jurisdictionMismatch) limitations.push(`Jurisdiction mismatch (${prop.locations.join(", ")} vs ${comp.evPlaces.join(", ")}).`);
  if (comp.phaseMismatch) limitations.push(`Election phase mismatch (${prop.phases.join(", ")} vs ${comp.evPhases.join(", ")}).`);
  if (comp.properNameMismatch) limitations.push("Candidate or proper-name mismatch detected.");
  if (comp.electionTypeMismatch) limitations.push("Election body/level mismatch.");
  if (comp.headlineContradictsBody) limitations.push("Article headline framing conflicts with verified body text.");
  if (comp.proposedVsImplementedMismatch) limitations.push("Passage describes a proposal/draft rather than an enacted rule.");
  if (relevanceStatus === "IRRELEVANT") limitations.push("Passage lacks sufficient proposition match to verify claim.");

  return {
    extractionStatus,
    relevanceStatus,
    relevanceScore,
    jurisdictionMatch,
    temporalMatch,
    propositionComparison: comp,
    limitations,
    reason:
      relevanceStatus === "IRRELEVANT"
        ? `Low proposition match (${Math.round(relevanceScore * 100)}%) between claim and retrieved passage.`
        : `Proposition match ${Math.round(relevanceScore * 100)}% (${overlapCount}/${claimTokens.size} key terms${matchedEntities.length > 0 ? `; entities: ${matchedEntities.join(", ")}` : ""}).`,
  };
}

/**
 * Determines logical entailment and final normalized stance of a single retrieved item
 * using proposition-level checks rather than keyword similarity alone.
 */
export function assessEvidenceEntailment(claimInput, evidenceItem, relevance = null) {
  const prop = extractClaimProposition(claimInput);
  const rel = relevance || assessSemanticRelevance(claimInput, evidenceItem);

  if (UNRETRIEVED_STATUSES.has(evidenceItem?.retrievalStatus || "")) {
    return {
      entailmentStatus: "UNAVAILABLE",
      entailmentConfidence: 0,
      stance: "UNAVAILABLE",
      relevantElementsMatched: [],
      assessmentReason: rel.reason,
      limitations: rel.limitations,
    };
  }

  if (rel.relevanceStatus === "IRRELEVANT" || rel.extractionStatus === "EMPTY") {
    return {
      entailmentStatus: "IRRELEVANT",
      entailmentConfidence: 0.1,
      stance: "IRRELEVANT",
      relevantElementsMatched: [],
      assessmentReason: rel.reason,
      limitations: rel.limitations,
    };
  }

  const passage = String(
    evidenceItem?.exactPassage || evidenceItem?.snippet || evidenceItem?.title || ""
  ).trim();
  const bodyOnly = String(evidenceItem?.exactPassage || evidenceItem?.snippet || "").trim();
  const titleAndPassage = `${evidenceItem?.title || ""} ${passage}`;
  const rawStance = evidenceItem?.stance || "NEUTRAL";
  const comp = rel.propositionComparison || comparePropositionToPassage(prop, evidenceItem);
  const limitations = [...rel.limitations];

  // FactCheck match tier gating: ONLY EXACT_MATCH / STRONG_MATCH can contribute verdict stance!
  const fcTier = evidenceItem?.rawJson?.factCheckMatch?.tier;
  if (fcTier && ["TOPIC_ONLY", "NO_MATCH", "PARTIAL_MATCH"].includes(fcTier)) {
    limitations.push(`Fact-check comparison tier (${fcTier}) does not directly establish this exact claim.`);
    return {
      entailmentStatus: "NEUTRAL",
      entailmentConfidence: 0.2,
      stance: "NEUTRAL",
      relevantElementsMatched: [],
      assessmentReason: `Fact-check item rated ${fcTier}; retained as discovery context only without verdict stance.`,
      limitations,
    };
  }

  // Scope/element mismatch guards: wrong year, wrong candidate name, wrong phase, wrong election type, wrong jurisdiction
  if (comp.properNameMismatch || comp.phaseMismatch || comp.electionTypeMismatch || comp.yearMismatch || comp.jurisdictionMismatch) {
    return {
      entailmentStatus: "NEUTRAL",
      entailmentConfidence: 0.2,
      stance: "NEUTRAL",
      relevantElementsMatched: [],
      assessmentReason: `Mismatch in entity, election phase, year, type, or jurisdiction prevents direct entailment (${limitations.join("; ")}).`,
      limitations,
    };
  }

  // Modality guard: proposed/draft rule NEVER supports a claim asserting an implemented mandatory rule
  if (comp.proposedVsImplementedMismatch) {
    limitations.push("Claim asserts enacted/mandatory policy while evidence describes only a proposal or draft.");
    return {
      entailmentStatus: rawStance === "CONTRADICTS" ? "CONTRADICTS" : "NEUTRAL",
      entailmentConfidence: 0.35,
      stance: rawStance === "CONTRADICTS" ? "CONTRADICTS" : "NEUTRAL",
      relevantElementsMatched: ["topic"],
      assessmentReason: "Evidence describes a proposal rather than an implemented rule; cannot support an enacted claim.",
      limitations,
    };
  }

  if (rel.relevanceStatus === "PARTIALLY_RELEVANT" && !fcTier) {
    limitations.push("Passage only partially overlaps with the claim proposition.");
    return {
      entailmentStatus: "NEUTRAL",
      entailmentConfidence: Math.round(rel.relevanceScore * 100) / 100,
      stance: "NEUTRAL",
      relevantElementsMatched: [],
      assessmentReason: `Passage only partially addresses claim proposition (${rel.reason}); kept NEUTRAL.`,
      limitations,
    };
  }

  const targetText = bodyOnly.length >= 25 ? bodyOnly : titleAndPassage;
  const hasRefutation = EXPLICIT_REFUTATION_PATTERN.test(targetText);
  const hasConfirmation = EXPLICIT_CONFIRMATION_PATTERN.test(targetText);

  // Rumor/allegation-only reporting stays NEUTRAL
  if (comp.passageIsRumourOrAllegationOnly) {
    limitations.push("Source reports unverified allegation or circulating rumor without authoritative confirmation.");
    return {
      entailmentStatus: "NEUTRAL",
      entailmentConfidence: 0.28,
      stance: "NEUTRAL",
      relevantElementsMatched: ["attribution"],
      assessmentReason: "Article quotes or reports an allegation/rumor without independent proof or refutation.",
      limitations,
    };
  }

  // Numerical mismatch on same metric (e.g., claim says 5000, evidence says 500 or opposite count) -> CONTRADICTS if authoritative/factcheck
  if (comp.numericalMismatch && (hasConfirmation || hasRefutation || rawStance === "CONTRADICTS")) {
    limitations.push(`Numerical discrepancy detected (claim ${prop.numbers.join(",")} vs passage ${comp.evNumbers.join(",")}).`);
    return {
      entailmentStatus: "CONTRADICTS",
      entailmentConfidence: Math.min(0.9, Math.max(0.55, rel.relevanceScore + 0.15)),
      stance: "CONTRADICTS",
      relevantElementsMatched: ["numbers", "proposition"],
      assessmentReason: `Retrieved evidence reports differing numerical value(s) (${comp.evNumbers.join(", ")}) vs claimed (${prop.numbers.join(", ")}).`,
      limitations,
    };
  }

  // Headline contradicts body -> trust body, NEVER mark misleading headline as SUPPORTS!
  if (comp.headlineContradictsBody) {
    return {
      entailmentStatus: "CONTRADICTS",
      entailmentConfidence: Math.min(0.9, Math.max(0.6, rel.relevanceScore + 0.2)),
      stance: "CONTRADICTS",
      relevantElementsMatched: ["body_vs_headline"],
      assessmentReason: "Headline framing contradicts the actual verified article body, which refutes the claim.",
      limitations,
    };
  }

  // Honor pre-classified fixture SUPPORTS/CONTRADICTS ONLY after checking polarity & refutation cues
  if (rawStance === "CONTRADICTS") {
    const conf = Math.min(0.95, Math.max(0.55, rel.relevanceScore + (hasRefutation || comp.polarityOpposite ? 0.25 : 0.1)));
    return {
      entailmentStatus: "CONTRADICTS",
      entailmentConfidence: Math.round(conf * 100) / 100,
      stance: "CONTRADICTS",
      relevantElementsMatched: ["entities", "proposition", "polarity"],
      assessmentReason: `Relevant passage explicitly refutes or contradicts the claim (${rel.reason}).`,
      limitations,
    };
  }

  if (rawStance === "SUPPORTS") {
    if (hasRefutation && !prop.negation.isNegated) {
      return {
        entailmentStatus: "CONTRADICTS",
        entailmentConfidence: Math.round(Math.min(0.9, rel.relevanceScore + 0.2) * 100) / 100,
        stance: "CONTRADICTS",
        relevantElementsMatched: ["negation_reversal"],
        assessmentReason: "Passage contains explicit refutation/negation reversing the claim.",
        limitations,
      };
    }
    if (comp.polarityOpposite && !prop.negation.isNegated && EXPLICIT_REFUTATION_PATTERN.test(targetText)) {
      return {
        entailmentStatus: "CONTRADICTS",
        entailmentConfidence: 0.8,
        stance: "CONTRADICTS",
        relevantElementsMatched: ["polarity"],
        assessmentReason: "Effective negation polarity of passage reverses the claim.",
        limitations,
      };
    }
    const conf = Math.min(0.95, Math.max(0.55, rel.relevanceScore + (hasConfirmation ? 0.2 : 0.08)));
    return {
      entailmentStatus: "SUPPORTS",
      entailmentConfidence: Math.round(conf * 100) / 100,
      stance: "SUPPORTS",
      relevantElementsMatched: ["entities", "proposition"],
      assessmentReason: `Relevant passage corroborates the claim elements (${rel.reason}).`,
      limitations,
    };
  }

  // Raw stance is NEUTRAL (live retrieved web/official text): deduce entailment strictly from proposition polarity & explicit markers
  if (hasRefutation && !prop.negation.isNegated) {
    return {
      entailmentStatus: "CONTRADICTS",
      entailmentConfidence: Math.round(Math.min(0.88, 0.45 + rel.relevanceScore * 0.45) * 100) / 100,
      stance: "CONTRADICTS",
      relevantElementsMatched: ["refutation_cues", "proposition"],
      assessmentReason: `Retrieved passage explicitly refutes the claim (${rel.reason}).`,
      limitations,
    };
  }

  if (comp.polarityOpposite && rel.relevanceScore >= 0.48 && (evidenceItem?.kind === "OFFICIAL" || evidenceItem?.kind === "FACT_CHECK" || hasConfirmation || hasRefutation)) {
    return {
      entailmentStatus: "CONTRADICTS",
      entailmentConfidence: Math.round(Math.min(0.84, 0.42 + rel.relevanceScore * 0.4) * 100) / 100,
      stance: "CONTRADICTS",
      relevantElementsMatched: ["polarity_reversal"],
      assessmentReason: `Authoritative passage expresses opposite polarity on the matched proposition (${rel.reason}).`,
      limitations,
    };
  }

  if (hasConfirmation && !comp.polarityOpposite && rel.relevanceScore >= 0.48) {
    return {
      entailmentStatus: "SUPPORTS",
      entailmentConfidence: Math.round(Math.min(0.85, 0.4 + rel.relevanceScore * 0.45) * 100) / 100,
      stance: "SUPPORTS",
      relevantElementsMatched: ["confirmation_cues", "proposition"],
      assessmentReason: `Authoritative passage confirms the matched proposition (${rel.reason}).`,
      limitations,
    };
  }

  return {
    entailmentStatus: "NEUTRAL",
    entailmentConfidence: Math.round(Math.min(0.65, rel.relevanceScore * 0.7) * 100) / 100,
    stance: "NEUTRAL",
    relevantElementsMatched: ["topic_context"],
    assessmentReason: `Relevant context retrieved (${rel.reason}), without conclusive logical confirmation or refutation.`,
    limitations,
  };
}

/**
 * Evaluates subject-aware source credibility tier cleanly separate from independence & truth.
 */
export function evaluateSubjectAuthority(claimInput, evidenceItem) {
  const claimText = (typeof claimInput === "string" ? claimInput : claimInput?.text || "").toLowerCase();
  const host = (evidenceItem?.actualHostname || extractDomain(evidenceItem?.url || evidenceItem?.sourceName || "")).toLowerCase();
  const cred = getSourceCredibility(host);
  let effectiveAuthority = evidenceItem?.sourceAuthority || cred.tier || "UNKNOWN";
  const notes = [];

  if (
    /\b(bjp\.org|inc\.in|aamaadmiparty\.org|aitmc\.org|dmk\.in)\b/i.test(host) ||
    evidenceItem?.sourceCategory === "POLITICAL_SOURCE"
  ) {
    effectiveAuthority = "POLITICAL_SOURCE";
    notes.push("Partisan/candidate/party statement cannot establish factual truth without independent corroboration.");
  }

  if (cred.tier === "UNRELIABLE") {
    effectiveAuthority = "UNRELIABLE";
  }

  const isOfficialProcedure = /\b(eci|epic|voter id|schedule|notification|roll|section|rule|aadhaar|booth|form 6|135b)\b/i.test(claimText);
  const isOfficialAuditAllegation = /\b(eci suppressed|commission rigged|officials hid|coverup|govt manipulated)\b/i.test(claimText);

  if (isOfficialAuditAllegation && effectiveAuthority === "OFFICIAL") {
    notes.push("Institutional wrongdoing allegation: official denial is weighed alongside independent judicial/journalistic evidence.");
  } else if (isOfficialProcedure && effectiveAuthority === "OFFICIAL") {
    notes.push("Direct statutory/procedural subject within official authority jurisdiction.");
  }

  return {
    effectiveAuthority,
    subjectNotes: notes,
  };
}

/**
 * Detects syndicated wire articles, mirrored portals, identical contentHashes,
 * and shared press-release text clusters across a set of evidence items.
 */
export function assessEvidenceClusterIndependence(items = []) {
  const seenHosts = new Set();
  const seenHashes = new Set();
  const clusters = [];

  return items.map((item, idx) => {
    const host = (item.actualHostname || extractDomain(item.url || item.sourceName || "")).toLowerCase();
    const hash = item.contentHash || null;
    const passage = String(item.exactPassage || item.snippet || item.title || "").trim();
    const shingles = passage.length >= 40 ? buildShingles(passage) : null;

    let isIndependent = true;
    let clusterKey = host || `item-${idx}`;
    let reason = "Originating domain and passage distinct from prior retrieved items.";

    if (host && seenHosts.has(host)) {
      isIndependent = false;
      clusterKey = `host:${host}`;
      reason = `Duplicate domain (${host}) already counted for this claim.`;
    } else if (hash && seenHashes.has(hash)) {
      isIndependent = false;
      clusterKey = `hash:${hash.slice(0, 12)}`;
      reason = "Identical normalized page content hash detected across sources.";
    } else if (shingles && shingles.size >= 8) {
      for (const existing of clusters) {
        const sim = jaccardSimilarity(shingles, existing.shingles);
        if (sim >= 0.70) {
          isIndependent = false;
          clusterKey = existing.clusterKey;
          reason = `Syndicated/duplicate wire or press-release copy (${Math.round(sim * 100)}% text overlap with ${existing.host || "prior source"}).`;
          break;
        }
      }
    }

    if (host) seenHosts.add(host);
    if (hash) seenHashes.add(hash);
    if (isIndependent && shingles && shingles.size >= 8) {
      clusters.push({ shingles, host, clusterKey });
    }

    return {
      ...item,
      isIndependent,
      sourceIndependence: {
        isIndependent,
        clusterKey,
        reason,
      },
    };
  });
}

/**
 * Full V2.1 multi-stage assessment for a list of evidence items against a claim.
 */
export function assessEvidenceSetForClaim(claimInput, evidenceItems = []) {
  const withIndependence = assessEvidenceClusterIndependence(evidenceItems);

  return withIndependence.map((item) => {
    const relevance = assessSemanticRelevance(claimInput, item);
    const entailment = assessEvidenceEntailment(claimInput, item, relevance);
    const subjectAuth = evaluateSubjectAuthority(claimInput, item);

    const mergedLimitations = Array.from(
      new Set([...(entailment.limitations || []), ...(subjectAuth.subjectNotes || [])])
    );

    const v2Assessment = {
      evidenceId: item.id,
      retrievalStatus: item.retrievalStatus || "DISCOVERED_UNRETRIEVED",
      extractionStatus: relevance.extractionStatus,
      relevanceStatus: relevance.relevanceStatus,
      relevanceScore: relevance.relevanceScore,
      entailmentStatus: entailment.entailmentStatus,
      entailmentConfidence: entailment.entailmentConfidence,
      stance: entailment.stance,
      relevantElementsMatched: entailment.relevantElementsMatched || [],
      sourceAuthority: subjectAuth.effectiveAuthority,
      sourceIndependence: item.sourceIndependence,
      publicationDate: item.publicationTimestamp
        ? new Date(item.publicationTimestamp).toISOString()
        : item.publicationDate || null,
      retrievalDate: item.retrievedAt ? new Date(item.retrievedAt).toISOString() : null,
      jurisdictionMatch: relevance.jurisdictionMatch,
      temporalMatch: relevance.temporalMatch,
      exactPassage: item.exactPassage || item.snippet || null,
      sourceUrl: item.canonicalUrl || item.url || null,
      contentHash: item.contentHash || null,
      assessmentReason: entailment.assessmentReason,
      limitations: mergedLimitations,
    };

    return {
      ...item,
      dbStance:
        entailment.stance === "SUPPORTS" || entailment.stance === "CONTRADICTS"
          ? entailment.stance
          : "NEUTRAL",
      assessedStance: entailment.stance,
      relevanceScore: relevance.relevanceScore,
      relevanceStatus: relevance.relevanceStatus,
      extractionStatus: relevance.extractionStatus,
      entailmentStatus: entailment.entailmentStatus,
      entailmentConfidence: entailment.entailmentConfidence,
      sourceAuthority: subjectAuth.effectiveAuthority,
      jurisdictionMatch: relevance.jurisdictionMatch,
      temporalMatch: relevance.temporalMatch,
      assessmentReason: entailment.assessmentReason,
      limitations: mergedLimitations,
      v2Assessment,
    };
  });
}

/**
 * Detects temporal superseding notices or genuine factual conflicts across assessed evidence.
 */
export function detectEvidenceConflicts(assessedItems = []) {
  const usable = assessedItems.filter(
    (e) =>
      !UNRETRIEVED_STATUSES.has(e.retrievalStatus || "") &&
      e.relevanceStatus !== "IRRELEVANT" &&
      e.assessedStance !== "IRRELEVANT" &&
      e.assessedStance !== "UNAVAILABLE"
  );

  const supporters = usable.filter((e) => (e.assessedStance || e.stance) === "SUPPORTS");
  const contradictors = usable.filter((e) => (e.assessedStance || e.stance) === "CONTRADICTS");

  const hasStanceConflict = supporters.length > 0 && contradictors.length > 0;

  const fcSup = supporters.filter((e) => e.kind === "FACT_CHECK");
  const fcCon = contradictors.filter((e) => e.kind === "FACT_CHECK");
  const hasFactCheckDisagreement = fcSup.length > 0 && fcCon.length > 0;

  const officialDated = usable
    .filter((e) => e.kind === "OFFICIAL" && (e.publicationTimestamp || e.publicationDate))
    .map((e) => ({
      item: e,
      ts: new Date(e.publicationTimestamp || e.publicationDate).getTime(),
    }))
    .filter((x) => Number.isFinite(x.ts))
    .sort((a, b) => b.ts - a.ts);

  let temporalConflict = false;
  if (officialDated.length >= 2) {
    const gapDays = (officialDated[0].ts - officialDated[officialDated.length - 1].ts) / (1000 * 60 * 60 * 24);
    if (gapDays > 90 && hasStanceConflict) {
      temporalConflict = true;
    }
  }

  return {
    hasConflict: hasStanceConflict || hasFactCheckDisagreement || temporalConflict,
    hasStanceConflict,
    hasFactCheckDisagreement,
    temporalConflict,
    supportersCount: supporters.length,
    contradictorsCount: contradictors.length,
    summary: hasFactCheckDisagreement
      ? "Published fact-checkers genuinely conflict on this claim; requires human adjudication (NEEDS_CONTEXT)."
      : temporalConflict
      ? "Older and newer official notices conflict across time; requires human verification of current circular."
      : hasStanceConflict
      ? `Conflicting evidence detected across retrieved sources (${supporters.length} supporting, ${contradictors.length} contradicting).`
      : null,
  };
}

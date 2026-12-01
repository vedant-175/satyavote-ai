import { attachEvidenceProvenance, verifyAndEnrichEvidenceLead } from "./provenance";
import { isMockModeAllowed } from "../security/env";
import {
  tokenizeSignificantWords,
  extractYears,
  extractDates,
  extractQuantities,
  extractJurisdictions,
  extractProperNames,
  computeEffectivePolarity,
} from "../evidence/assess";

/**
 * Maps unstructured textual rating strings from fact-checking organizations
 * to explicit platform stance: SUPPORTS, CONTRADICTS, or NEUTRAL.
 */
export function mapRatingToStance(textualRating = "") {
  const clean = (textualRating || "").toLowerCase().trim();

  if (!clean) return "NEUTRAL";

  if (
    clean.includes("unverified") ||
    clean.includes("not verified") ||
    clean.includes("unconfirmed") ||
    clean.includes("explainer") ||
    clean.includes("inconclusive") ||
    clean.includes("needs context") ||
    clean.includes("missing context")
  ) {
    return "NEUTRAL";
  }

  const contradictTerms = [
    "false",
    "fake",
    "incorrect",
    "debunked",
    "fabricated",
    "hoax",
    "distorted",
    "baseless",
    "manipulated",
    "wrong",
    "untrue",
    "misleading",
    "partly false",
    "mostly false",
    "out of context",
    "exaggerated",
  ];

  if (contradictTerms.some((term) => clean.includes(term))) {
    return "CONTRADICTS";
  }

  const supportTerms = [
    "true",
    "correct",
    "verified",
    "accurate",
    "authentic",
    "confirmed",
  ];

  if (supportTerms.some((term) => clean.includes(term))) {
    return "SUPPORTS";
  }

  return "NEUTRAL";
}

/**
 * Compares the submitted claim against Google Fact Check's `claimReviewed` text + review title
 * across entities/names, subject/predicate, location/jurisdiction, dates/year, numbers, and negation polarity.
 * Classifies into explicit V2.1 tiers: EXACT_MATCH | STRONG_MATCH | PARTIAL_MATCH | TOPIC_ONLY | NO_MATCH.
 * Only EXACT_MATCH and STRONG_MATCH may contribute verdict stance.
 */
export function scoreFactCheckMatch(submittedClaimText, reviewedClaimText, reviewTitle = "") {
  const claim = String(submittedClaimText || "").trim();
  const reviewed = `${reviewedClaimText || ""} ${reviewTitle || ""}`.trim();

  if (!claim || !reviewed) {
    return {
      score: 0,
      tier: "NO_MATCH",
      canContributeToVerdict: false,
      negationParityMismatch: false,
      reason: "Missing claim comparison text.",
      breakdown: {},
    };
  }

  const claimTokens = new Set(tokenizeSignificantWords(claim));
  const revTokens = new Set(tokenizeSignificantWords(reviewed));
  let overlap = 0;
  for (const tok of claimTokens) {
    if (revTokens.has(tok)) overlap++;
  }
  const tokenRecall = claimTokens.size > 0 ? overlap / claimTokens.size : 0;

  const claimNames = extractProperNames(claim);
  const revNames = extractProperNames(reviewed);
  const nameMismatch =
    claimNames.length > 0 &&
    revNames.length > 0 &&
    !claimNames.some((n) => revNames.some((rn) => rn.toLowerCase() === n.toLowerCase()));

  const claimYears = extractYears(claim);
  const revYears = extractYears(reviewed);
  const yearConflict =
    claimYears.length > 0 && revYears.length > 0 && !claimYears.some((y) => revYears.includes(y));

  const claimDates = extractDates(claim);
  const revDates = extractDates(reviewed);
  const dateConflict =
    claimDates.length > 0 && revDates.length > 0 && !claimDates.some((d) => revDates.includes(d));

  const claimPlaces = extractJurisdictions(claim).filter((p) => p !== "india");
  const revPlaces = extractJurisdictions(reviewed);
  const placeConflict =
    claimPlaces.length > 0 &&
    revPlaces.length > 0 &&
    !claimPlaces.some((p) => revPlaces.includes(p)) &&
    !revPlaces.includes("india");

  const claimNums = extractQuantities(claim);
  const revNums = extractQuantities(reviewed);
  const numConflict =
    claimNums.length > 0 && revNums.length > 0 && !claimNums.some((n) => revNums.includes(n));

  const claimPol = computeEffectivePolarity(claim);
  const reviewedPol = computeEffectivePolarity(reviewedClaimText || reviewed);
  const negationParityMismatch = Boolean(reviewedClaimText && claimPol.polarity !== reviewedPol.polarity);

  const uncorroboratedPlaceGap =
    claimPlaces.length > 0 && revPlaces.length === 0;

  let score = tokenRecall;
  if (claimNums.length > 0 && claimNums.some((n) => revNums.includes(n))) score += 0.15;
  if (nameMismatch) score -= 0.40;
  if (yearConflict) score -= 0.35;
  if (dateConflict) score -= 0.25;
  if (placeConflict) score -= 0.30;
  if (uncorroboratedPlaceGap) score -= 0.12;
  if (numConflict) score -= 0.30;
  if (negationParityMismatch) score -= 0.25;

  score = Math.max(0, Math.min(1, Math.round(score * 100) / 100));

  const hasHardConflict = nameMismatch || yearConflict || dateConflict || placeConflict || numConflict || negationParityMismatch;

  let tier = "NO_MATCH";
  if (!hasHardConflict && !uncorroboratedPlaceGap && score >= 0.78) {
    tier = "EXACT_MATCH";
  } else if (!hasHardConflict && !uncorroboratedPlaceGap && score >= 0.62) {
    tier = "STRONG_MATCH";
  } else if (!nameMismatch && !yearConflict && !placeConflict && score >= 0.38) {
    tier = "PARTIAL_MATCH";
  } else if (score >= 0.15 || overlap >= 1) {
    tier = "TOPIC_ONLY";
  }

  const canContributeToVerdict = tier === "EXACT_MATCH" || tier === "STRONG_MATCH";

  const notes = [];
  if (nameMismatch) notes.push(`Entity/candidate mismatch (${claimNames.join(",")} vs ${revNames.join(",")})`);
  if (yearConflict) notes.push(`Year mismatch (${claimYears.join(",")} vs ${revYears.join(",")})`);
  if (dateConflict) notes.push(`Date mismatch (${claimDates.join(",")} vs ${revDates.join(",")})`);
  if (placeConflict) notes.push(`Jurisdiction mismatch (${claimPlaces.join(",")} vs ${revPlaces.join(",")})`);
  if (numConflict) notes.push(`Numeric mismatch (${claimNums.join(",")} vs ${revNums.join(",")})`);
  if (negationParityMismatch) notes.push("Negation polarity reversed between submitted claim and reviewed claim");

  return {
    score,
    tier,
    canContributeToVerdict,
    negationParityMismatch,
    reason:
      notes.length > 0
        ? notes.join("; ")
        : `Claim comparison ${tier} (${Math.round(score * 100)}%, ${overlap}/${claimTokens.size} tokens matched).`,
    breakdown: {
      tokenRecall: Math.round(tokenRecall * 100) / 100,
      nameMismatch,
      yearConflict,
      dateConflict,
      placeConflict,
      numConflict,
      negationParityMismatch,
    },
  };
}

/**
 * Mock fallback generator for Google Fact Check API.
 */
function mockFactCheckSearch(query) {
  const clean = (query || "").toLowerCase();

  if (clean.includes("voter id") || clean.includes("epic") || clean.includes("vote without")) {
    return [
      {
        kind: "FACT_CHECK",
        sourceName: "PIB Fact Check",
        url: "https://pib.gov.in/factcheck/voter-id-myth",
        title: "PIB Fact Check: EPIC Card Not Mandatory If Registered on Electoral Roll",
        snippet: "Viral claim stating voters cannot cast vote without physical voter ID card is FALSE. ECI allows 12 alternative documents including Aadhaar, Driving License, and Passport.",
        stance: "CONTRADICTS",
        rawJson: {
          publisher: "Press Information Bureau Fact Check",
          textualRating: "False",
          claimReviewed: "Citizens without physical voter ID card cannot vote under any circumstances",
          claimDate: "2024-04-12",
          factCheckMatch: { score: 0.88, tier: "EXACT_MATCH", canContributeToVerdict: true },
        },
      },
      {
        kind: "FACT_CHECK",
        sourceName: "BOOM Live",
        url: "https://boomlive.in/fact-check/eci-12-alternative-documents-voting",
        title: "No Voter ID? You Can Still Vote If Enrolled In Voter List: ECI Rules Explained",
        snippet: "Fact Check: The viral social media message claiming voters are disenfranchised without EPIC is misleading and contradicted by Election Commission guidelines.",
        stance: "CONTRADICTS",
        rawJson: {
          publisher: "BOOM Live",
          textualRating: "Misleading / False",
          claimReviewed: "Voters whose names are on the electoral roll are prohibited from using alternative photo IDs",
          factCheckMatch: { score: 0.84, tier: "EXACT_MATCH", canContributeToVerdict: true },
        },
      },
    ];
  }

  if (clean.includes("battery") || clean.includes("evm") || clean.includes("99%") || clean.includes("74%")) {
    return [
      {
        kind: "FACT_CHECK",
        sourceName: "Alt News",
        url: "https://altnews.in/viral-claim-evm-battery-percentage-tampering-fact-check",
        title: "Fact Check: Viral correlation between EVM battery percentage and rigged votes is baseless",
        snippet: "Alt News found no technical correlation between battery level and EVM firmware. ECI confirmed alkaline control unit batteries operate independently of vote tabulation.",
        stance: "CONTRADICTS",
        rawJson: {
          publisher: "Alt News",
          textualRating: "Baseless & False",
          claimReviewed: "EVM machines with 99% battery charge have been pre-programmed with biased votes",
          factCheckMatch: { score: 0.86, tier: "EXACT_MATCH", canContributeToVerdict: true },
        },
      },
    ];
  }

  if (clean.includes("aadhaar") || clean.includes("delete") || clean.includes("roll")) {
    return [
      {
        kind: "FACT_CHECK",
        sourceName: "The Quint (WebQoof)",
        url: "https://thequint.com/news/webqoof/aadhaar-not-linked-voter-list-name-deleted-fact-check",
        title: "Voter Names Deleted for Not Linking Aadhaar? Supreme Court and ECI Rebut Viral Rumor",
        snippet: "Supreme Court and ECI clarified that Aadhaar linking under Section 23 of RPA is voluntary. No voter's name can be struck off solely for non-submission of Aadhaar.",
        stance: "CONTRADICTS",
        rawJson: {
          publisher: "The Quint",
          textualRating: "False",
          claimReviewed: "Names of voters without linked Aadhaar cards have been deleted from the official voter list",
          factCheckMatch: { score: 0.87, tier: "EXACT_MATCH", canContributeToVerdict: true },
        },
      },
    ];
  }

  return [];
}

/**
 * Searches the Google Fact Check Tools API (claims:search) with 5-tier exact-claim comparison & provenance verification.
 */
export async function searchFactCheckDatabase(claimText, options = {}) {
  const apiKey = process.env.GOOGLE_FACTCHECK_API_KEY;
  const languageCode = options.languageCode || "en";

  if (isMockModeAllowed()) {
    return attachEvidenceProvenance(mockFactCheckSearch(claimText), "MOCK");
  }

  if (!apiKey) {
    console.warn("[FactCheck API] GOOGLE_FACTCHECK_API_KEY is missing in live mode; skipping.");
    return [];
  }

  const encodedQuery = encodeURIComponent(claimText.slice(0, 150));
  const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodedQuery}&languageCode=${encodeURIComponent(languageCode)}&key=${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      console.warn(`[FactCheck API] Request failed (${res.status}) in live mode; returning empty results.`);
      return [];
    }

    const data = await res.json();
    const claims = data.claims || [];
    const leads = [];

    for (const item of claims) {
      const reviews = Array.isArray(item.claimReview) ? item.claimReview.slice(0, 3) : [];
      for (const review of reviews) {
        if (!review) continue;

        const match = scoreFactCheckMatch(claimText, item.text || "", review.title || "");
        const textualRating = review.textualRating || "Unverified";
        const originalStance = mapRatingToStance(textualRating);

        // STRICT V2.1 GATE: Only EXACT_MATCH or STRONG_MATCH may carry verdict stance!
        const gatedStance = match.canContributeToVerdict ? originalStance : "NEUTRAL";

        leads.push({
          kind: "FACT_CHECK",
          sourceName: review.publisher?.name || "Fact-Checking Publisher",
          url: review.url || null,
          title: review.title || item.text || "Published Fact Check",
          snippet: `Claim reviewed: "${item.text || ""}". Original Rating: "${textualRating}" by ${review.publisher?.name || "Independent Publisher"}. Match Tier: ${match.tier} (${Math.round(match.score * 100)}%).`,
          publicationDate: review.reviewDate || item.claimDate || null,
          stance: gatedStance,
          rawJson: {
            claimReviewed: item.text,
            claimant: item.claimant,
            claimDate: item.claimDate,
            reviewDate: review.reviewDate,
            publisher: review.publisher,
            textualRating,
            originalRatingStance: originalStance,
            reviewUrl: review.url,
            factCheckMatch: match,
          },
        });
      }
    }

    const verifiedResults = await Promise.all(
      leads.map((lead) =>
        verifyAndEnrichEvidenceLead(lead, {
          claimText,
          fetcher: options.fetcher,
        })
      )
    );

    return verifiedResults;
  } catch (err) {
    console.warn(`[FactCheck API] Network error in live mode:`, err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

import { attachEvidenceProvenance, verifyAndEnrichEvidenceLead } from "./provenance";
import { isMockModeAllowed } from "../security/env";
import {
  tokenizeSignificantWords,
  extractYears,
  extractQuantities,
  extractJurisdictions,
} from "../evidence/assess";

const NEGATION_CUES = /\b(not|no|never|cannot|can't|without|banned|cancelled|canceled|false|fake|denied|did not|do not|prohibited)\b/i;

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
    "गलत",
    "झूठ",
    "भ्रामक",
    "ਫਰਜ਼ੀ",
    "ਗਲਤ",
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
    "सच",
    "ਸੱਚ",
    "ਸਹੀ",
  ];

  if (supportTerms.some((term) => clean.includes(term))) {
    return "SUPPORTS";
  }

  return "NEUTRAL";
}

/**
 * Compares the submitted claim against Google Fact Check's `claimReviewed` text + review title
 * across entities, predicates, numbers, years, jurisdiction, and negation framing.
 * Prevents topic-only keyword hits on unrelated claims from forcing a false verdict.
 */
export function scoreFactCheckMatch(submittedClaimText, reviewedClaimText, reviewTitle = "") {
  const claim = String(submittedClaimText || "").trim();
  const reviewed = `${reviewedClaimText || ""} ${reviewTitle || ""}`.trim();

  if (!claim || !reviewed) {
    return {
      score: 0,
      tier: "TOPIC_ONLY",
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

  const claimYears = extractYears(claim);
  const revYears = extractYears(reviewed);
  const yearConflict =
    claimYears.length > 0 && revYears.length > 0 && !claimYears.some((y) => revYears.includes(y));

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

  // If submitted claim states X and reviewed claim states NOT-X, FactCheck polarity matches the opposite framing
  const claimNeg = NEGATION_CUES.test(claim);
  const reviewedNeg = NEGATION_CUES.test(reviewedClaimText || "");
  const negationParityMismatch = Boolean(reviewedClaimText && claimNeg !== reviewedNeg);

  let score = tokenRecall;
  if (claimNums.length > 0 && claimNums.some((n) => revNums.includes(n))) score += 0.15;
  if (yearConflict) score -= 0.35;
  if (placeConflict) score -= 0.30;
  if (numConflict) score -= 0.25;
  if (negationParityMismatch) score -= 0.20;

  score = Math.max(0, Math.min(1, Math.round(score * 100) / 100));

  let tier = "TOPIC_ONLY";
  if (score >= 0.58 && !yearConflict && !placeConflict) tier = "EXACT_MATCH";
  else if (score >= 0.40 && !yearConflict && !placeConflict) tier = "CLOSE_MATCH";

  const notes = [];
  if (yearConflict) notes.push(`Year mismatch (${claimYears.join(",")} vs ${revYears.join(",")})`);
  if (placeConflict) notes.push(`Jurisdiction mismatch (${claimPlaces.join(",")} vs ${revPlaces.join(",")})`);
  if (numConflict) notes.push(`Numeric value mismatch (${claimNums.join(",")} vs ${revNums.join(",")})`);
  if (negationParityMismatch) notes.push("Negation polarity differs between submitted claim and reviewed claim");

  return {
    score,
    tier,
    negationParityMismatch,
    reason:
      notes.length > 0
        ? notes.join("; ")
        : `Lexical/proposition overlap ${Math.round(score * 100)}% (${overlap}/${claimTokens.size} tokens).`,
    breakdown: {
      tokenRecall: Math.round(tokenRecall * 100) / 100,
      yearConflict,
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
          factCheckMatch: { score: 0.88, tier: "EXACT_MATCH" },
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
          claimReviewed: "Voters whose names are on the electoral roll cannot use alternative photo IDs",
          factCheckMatch: { score: 0.84, tier: "EXACT_MATCH" },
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
          claimReviewed: "EVM machines with 99% battery charge have pre-programmed votes",
          factCheckMatch: { score: 0.86, tier: "EXACT_MATCH" },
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
          claimReviewed: "Names of voters without linked Aadhaar cards have been deleted from voter list",
          factCheckMatch: { score: 0.87, tier: "EXACT_MATCH" },
        },
      },
    ];
  }

  return [];
}

/**
 * Searches the Google Fact Check Tools API (claims:search) with exact-claim comparison & provenance verification.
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
        let stance = mapRatingToStance(textualRating);

        // If negation polarity is inverted or only topic overlap exists, NEVER carry over opposite rating!
        if (match.tier === "TOPIC_ONLY") {
          stance = "NEUTRAL";
        } else if (match.negationParityMismatch && (stance === "SUPPORTS" || stance === "CONTRADICTS")) {
          stance = "NEUTRAL";
        }

        leads.push({
          kind: "FACT_CHECK",
          sourceName: review.publisher?.name || "Fact-Checking Publisher",
          url: review.url || null,
          title: review.title || item.text || "Published Fact Check",
          snippet: `Claim reviewed: "${item.text || ""}". Rated as: ${textualRating} by ${review.publisher?.name || "Independent Publisher"}. Match: ${match.tier} (${Math.round(match.score * 100)}%).`,
          publicationDate: review.reviewDate || item.claimDate || null,
          stance,
          rawJson: {
            claimReviewed: item.text,
            claimant: item.claimant,
            claimDate: item.claimDate,
            reviewDate: review.reviewDate,
            publisher: review.publisher,
            textualRating,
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

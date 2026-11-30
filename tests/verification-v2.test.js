import assert from "node:assert";
import { prisma } from "../lib/db/prisma";
import {
  validateAndAssessExtractionQuality,
  mockClaimExtraction,
  PROMPT_VERSION,
} from "../lib/ai/prompts/claim-extraction.v1";
import {
  analyzeLanguageProfile,
  validateTranslationFidelity,
  normalizeToEnglish,
} from "../lib/integrations/translate";
import {
  assessSemanticRelevance,
  assessEvidenceEntailment,
  assessEvidenceSetForClaim,
  assessEvidenceClusterIndependence,
  detectEvidenceConflicts,
} from "../lib/evidence/assess";
import { scoreFactCheckMatch, mapRatingToStance } from "../lib/integrations/factcheck";
import { verifyPublisherHostname } from "../config/sources";
import { evaluateImageAttributionContext } from "../lib/integrations/image";
import {
  computeClaimScoreAndVerdict,
  reconcileJudgementWithDeterministicScoring,
} from "../lib/scoring/score";
import { runVerificationPipeline } from "../lib/pipeline/orchestrator";

async function runV2VerificationTests() {
  console.log("==================================================");
  console.log("🧪 RUNNING V2 VERIFICATION ENGINE AUDIT SUITE");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  function check(cond, name) {
    if (cond) {
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${name}`);
      failed++;
    }
  }

  // --- CATEGORY A: CLAIM EXTRACTION & VALIDATION ---
  console.log("--- A. Claim Extraction & Validation ---");
  check(PROMPT_VERSION === "claim-extraction.v2", "Claim extraction prompt version is v2");

  const emptyQuality = validateAndAssessExtractionQuality({ claims: [], extractedContext: "" });
  check(!emptyQuality.isValid && emptyQuality.extractionStatus === "NEEDS_REVIEW" && emptyQuality.claims.length === 0, "Empty extraction returns NEEDS_REVIEW with 0 invented claims");

  const wholeArticleDump =
    "Welcome to our election portal. Cookie policy accepts all sessions. " +
    "Read more news about regional rallies today. Voters gathered at town halls across North India. " +
    "Weather remained sunny during afternoon hours. Analysts discussed general turnout trends. Subscribe now for alerts.";
  const boilerplateQuality = validateAndAssessExtractionQuality({
    claims: [{ text: wholeArticleDump, checkable: true, type: "FACTUAL", language: "en", entities: [] }],
  });
  check(boilerplateQuality.claims.length === 0 && boilerplateQuality.rejectedFragmentsCount === 1, "Unsplit multi-sentence article dump (>520 chars) rejected instead of treated as single claim");

  const nonCheckableGuard = validateAndAssessExtractionQuality({
    claims: [
      { text: "Did ECI announce new polling rules today?", checkable: true, type: "FACTUAL", language: "en", entities: ["ECI"] },
      { text: "Abki baar clean sweep!", checkable: true, type: "SLOGAN", language: "en", entities: [] },
      { text: "This party is terribly corrupt.", checkable: true, type: "OPINION", language: "en", entities: [] },
      { text: "Opposition will win 300 seats in 2029.", checkable: true, type: "PREDICTION", language: "en", entities: [] },
      { text: "Someone secretly rigged something yesterday there.", checkable: true, type: "AMBIGUOUS", language: "en", entities: [] },
    ],
  });
  check(nonCheckableGuard.claims.length === 5 && nonCheckableGuard.checkableCount === 0, "Questions, slogans, opinions, predictions, and ambiguous claims forced to checkable=false");

  // --- CATEGORY B: MULTILINGUAL PROCESSING & SAFE TRANSLATION ---
  console.log("\n--- B. Multilingual Processing & Safe Translation ---");
  const taProfile = analyzeLanguageProfile("தேர்தல் ஆணையம் புதிய விதிகளை அறிவித்தது.");
  check(taProfile.detectedLanguage === "ta", "Tamil script accurately detected as 'ta'");
  const mixedProfile = analyzeLanguageProfile("ECI clarified that वोट डालने के लिए Aadhaar अनिवार्य नहीं है", "en");
  check(mixedProfile.isMixedLanguage === true && mixedProfile.hintMismatch === true, "Mixed Hindi-English claim detects isMixedLanguage & hintMismatch");

  const droppedNumCheck = validateTranslationFidelity("99% बैटरी वाली ईवीएम 2024", "EVMs have pre-set votes");
  check(!droppedNumCheck.valid, "Fidelity gate rejects translation that dropped numeric tokens (99%, 2024)");

  const droppedNegCheck = validateTranslationFidelity("आधार अनिवार्य नहीं है", "Aadhaar is mandatory");
  check(!droppedNegCheck.valid, "Fidelity gate rejects translation that dropped negation");

  const placeholderCheck = validateTranslationFidelity("कुछ टेक्स्ट", "[Hindi translation]: कुछ टेक्स्ट");
  check(!placeholderCheck.valid, "Fidelity gate rejects placeholder bracketed mock translation");

  const failedLiveTrans = await normalizeToEnglish("चुनाव आयोग ने मतदान रद्द किया", "hi", {
    forceLive: true,
    maxAttempts: 1,
    translator: async () => {
      throw new Error("Simulated live LLM timeout");
    },
  });
  check(
    failedLiveTrans.translated === false &&
      failedLiveTrans.translationStatus === "FAILED_ORIGINAL_ONLY" &&
      failedLiveTrans.requiresTranslationReview === true &&
      !failedLiveTrans.englishText.includes("[Hindi translation]"),
    "Live translation failure NEVER returns placeholder text and marks requiresTranslationReview"
  );

  // --- CATEGORY C: EVIDENCE RELEVANCE, ENTAILMENT & UNAVAILABLE SEPARATION ---
  console.log("\n--- C. Evidence Relevance & Entailment ---");
  const unretrievedItem = {
    id: "ev-unret",
    kind: "OFFICIAL",
    sourceName: "ECI",
    url: "https://eci.gov.in/unreachable",
    retrievalStatus: "DISCOVERED_UNRETRIEVED",
    stance: "CONTRADICTS",
  };
  const unretrievedAssess = assessEvidenceSetForClaim({ text: "Polling cancelled in Lucknow" }, [unretrievedItem])[0];
  check(
    unretrievedAssess.assessedStance === "UNAVAILABLE" && unretrievedAssess.extractionStatus === "UNAVAILABLE",
    "Unretrieved discovery lead receives UNAVAILABLE stance & extractionStatus"
  );

  const irrelevantOfficial = {
    id: "ev-irrel",
    kind: "OFFICIAL",
    sourceName: "ECI",
    url: "https://eci.gov.in/form6-registration",
    retrievalStatus: "RETRIEVED",
    title: "Form 6 New Voter Registration Schedule Guidelines",
    exactPassage: "Citizens attaining age 18 can apply via Form 6 on voters.eci.gov.in portal.",
    stance: "SUPPORTS",
  };
  const relIrrel = assessSemanticRelevance({ text: "Polling cancelled in Lucknow due to floods today", entities: ["Lucknow"] }, irrelevantOfficial);
  const entIrrel = assessEvidenceEntailment({ text: "Polling cancelled in Lucknow due to floods today" }, irrelevantOfficial, relIrrel);
  check(relIrrel.relevanceStatus === "IRRELEVANT" && entIrrel.stance === "IRRELEVANT", "Irrelevant official ECI Form-6 page rejected as IRRELEVANT for polling cancellation claim");

  const rumorOnlyNews = {
    id: "ev-rumor",
    kind: "WEB",
    sourceName: "Daily News",
    url: "https://dailynews.example/post",
    retrievalStatus: "RETRIEVED",
    title: "Viral social media post alleges Lucknow EVM booths switched overnight",
    exactPassage: "Social media users claim Lucknow EVM booths were switched overnight, sparking heated debate online.",
    stance: "NEUTRAL",
  };
  const rumorEnt = assessEvidenceEntailment({ text: "Lucknow EVM booths were switched overnight" }, rumorOnlyNews);
  check(rumorEnt.stance === "NEUTRAL", "Rumor-reporting article without authoritative check stays NEUTRAL");

  const yearMismatchRel = assessSemanticRelevance(
    { text: "Polling booths cancelled in Lucknow in 2026 Lok Sabha phase", entities: ["Lucknow"] },
    {
      retrievalStatus: "RETRIEVED",
      title: "2019 Lok Sabha Lucknow booth update",
      exactPassage: "In May 2019 polling booths in Lucknow reported normal turnout without cancellation.",
    }
  );
  check(yearMismatchRel.temporalMatch === false, "Detects 2019 vs 2026 year/temporal mismatch");

  // --- CATEGORY D: GOOGLE FACT CHECK EXACT-CLAIM MATCHING & CONFLICTS ---
  console.log("\n--- D. Google Fact Check Exact Matching & Conflicts ---");
  const topicMismatchFc = scoreFactCheckMatch(
    "Bihar assembly election dates postponed to December 2026",
    "Maharashtra 2019 assembly polling dates postponed due to rains",
    "Fact Check: Maharashtra polls 2019"
  );
  check(topicMismatchFc.tier === "TOPIC_ONLY", "Google FactCheck wrong-state & wrong-year hit downgraded to TOPIC_ONLY");

  const exactFc = scoreFactCheckMatch(
    "Citizens without physical voter ID card cannot vote under any circumstances",
    "Voters without physical voter ID card cannot vote under any circumstances",
    "Fact Check: Voter ID compulsion"
  );
  check(exactFc.tier === "EXACT_MATCH", "Exact claim match scores EXACT_MATCH");

  const conflictingItems = [
    {
      id: "fc-1",
      kind: "FACT_CHECK",
      sourceName: "Alt News",
      url: "https://altnews.in/a",
      retrievalStatus: "RETRIEVED",
      sourceAuthority: "CREDIBLE",
      title: "Claim that Form 17C totals differed is FALSE",
      exactPassage: "Claim that Form 17C totals differed in Surat constituency is false and debunked.",
      stance: "CONTRADICTS",
      isIndependent: true,
    },
    {
      id: "fc-2",
      kind: "FACT_CHECK",
      sourceName: "Factly",
      url: "https://factly.in/b",
      retrievalStatus: "RETRIEVED",
      sourceAuthority: "CREDIBLE",
      title: "Verified record shows Form 17C totals differed in Surat constituency",
      exactPassage: "Official record confirmed Form 17C totals differed in Surat constituency before recount.",
      stance: "SUPPORTS",
      isIndependent: true,
    },
  ];
  const conflictDet = computeClaimScoreAndVerdict({
    text: "Form 17C totals differed in Surat constituency",
    checkable: true,
    evidence: conflictingItems,
  });
  check(
    conflictDet.verdict === "UNVERIFIED" && conflictDet.arbitrationCategory === "NEEDS_CONTEXT",
    "Fact-checker disagreement forces UNVERIFIED / NEEDS_CONTEXT and routes to human review"
  );

  // --- CATEGORY E: SYNDICATED DUPLICATES & PARTISAN SOURCES ---
  console.log("\n--- E. Syndication & Source Governance ---");
  const sharedWire =
    "Press Trust report from New Delhi states Election Commission inspected polling preparedness across twenty four districts ahead of counting day with District Magistrates present.";
  const syndicatedCluster = assessEvidenceClusterIndependence([
    { actualHostname: "paper1.example.com", contentHash: "h1", exactPassage: sharedWire },
    { actualHostname: "paper2.example.com", contentHash: "h2", exactPassage: sharedWire },
    { actualHostname: "paper3.example.com", contentHash: "h3", exactPassage: sharedWire },
  ]);
  check(
    syndicatedCluster[0].isIndependent === true &&
      syndicatedCluster[1].isIndependent === false &&
      syndicatedCluster[2].isIndependent === false,
    "Syndicated wire copies across different hostnames are collapsed to 1 independent cluster"
  );

  const partisanOnly = reconcileJudgementWithDeterministicScoring({
    llmJudgement: { verdict: "SUPPORTED", confidence: 0.92, reasoning: "Party statement claims it.", usedEvidenceIds: ["ev-party-1"] },
    storedEvidence: [
      {
        id: "ev-party-1",
        kind: "WEB",
        sourceName: "Party IT Portal",
        url: "https://bjp.org/press/claim",
        actualHostname: "bjp.org",
        retrievalStatus: "RETRIEVED",
        sourceCategory: "POLITICAL_SOURCE",
        title: "Party claims opposing candidate violated MCC in Jaipur",
        exactPassage: "Official statement by party spokesperson claims opposing candidate violated MCC in Jaipur.",
        stance: "SUPPORTS",
        isIndependent: true,
      },
    ],
    checkable: true,
    claimText: "Opposing candidate violated MCC in Jaipur",
  });
  check(
    partisanOnly.verdict === "UNVERIFIED" && partisanOnly.confidence <= 0.4,
    "Single partisan source cannot produce SUPPORTED verdict even if LLM outputs SUPPORTED at 0.92"
  );

  const lookalikeCheck = verifyPublisherHostname("https://eci-gov-verify.example.com/notice", ["eci.gov.in"]);
  check(!lookalikeCheck.valid, "Impersonating ECI lookalike domain blocked by publisher verification");

  // --- CATEGORY F: DETERMINISTIC ARBITRATION & IMAGE ATTRIBUTION ---
  console.log("\n--- F. Authoritative Deterministic Arbitration & Image Rules ---");
  const aiOnlyImg = computeClaimScoreAndVerdict({
    text: "Booth workers distributing voter slips in Nagpur.",
    checkable: true,
    evidence: [
      {
        id: "ev-bg",
        kind: "WEB",
        sourceName: "Local Paper",
        url: "https://localpaper.example.com/slips",
        retrievalStatus: "RETRIEVED",
        title: "Voter slip distribution in Nagpur",
        exactPassage: "Volunteers discussed general election booth locations in Nagpur ahead of voting.",
        stance: "NEUTRAL",
        isIndependent: true,
      },
    ],
    imageFlags: ["ESTIMATE: High likelihood of AI / synthetic media generation (88%); requires human forensic verification."],
  });
  check(aiOnlyImg.verdict !== "CONTRADICTED", "High AI-detector estimate alone NEVER forces CONTRADICTED verdict");

  const neutralOldPhotoCtx = evaluateImageAttributionContext({
    userProvidedHint: "Archival booth photo from 2019 Lok Sabha General Election in UP",
    ocrText: "Lok Sabha 2019 Polling Station",
    reverseSearch: { isRecycledMedia: true, earliestAppearanceDate: "2019-04-18", matches: [] },
    exif: { captureDate: "2019-04-18" },
  });
  check(!neutralOldPhotoCtx.attributionContradicted, "Old 2019 photo honestly labeled 2019 does NOT flag attribution contradiction");

  const misleadingRecycledCtx = evaluateImageAttributionContext({
    userProvidedHint: "Breaking today in 2026 elections voters blocked at booth!",
    ocrText: "2026 POLLING BOOTH",
    reverseSearch: { isRecycledMedia: true, earliestAppearanceDate: "2019-04-18", matches: [] },
    exif: { captureDate: "2019-04-18" },
  });
  check(misleadingRecycledCtx.attributionContradicted === true, "2019 photo falsely framed as breaking 2026 event triggers attribution contradiction");

  // --- CATEGORY G: EMPTY EXTRACTION E2E SAFETY (NO 250-CHAR SYNTHESIS BUG) ---
  console.log("\n--- G. Empty/Garbage Pipeline Safety (No 250-char Fallback Bug) ---");
  const garbageSub = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "!!!   ??   ###",
      language: "en",
      status: "RECEIVED",
    },
  });
  const garbageResult = await runVerificationPipeline(garbageSub.id);
  const garbageClaimsInDb = await prisma.claim.findMany({ where: { submissionId: garbageSub.id } });
  check(
    garbageResult.claimsCount === 0 &&
      garbageClaimsInDb.length === 0 &&
      garbageResult.status === "IN_REVIEW",
    "Empty/gibberish extraction stages IN_REVIEW with 0 claims instead of fabricating a 250-char claim"
  );

  // Clean up test submission
  await prisma.submission.delete({ where: { id: garbageSub.id } }).catch(() => {});

  console.log("\n==================================================");
  console.log(`V2 VERIFICATION SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  await prisma.$disconnect();
  if (failed > 0) process.exit(1);
  process.exit(0);
}

runV2VerificationTests().catch(async (err) => {
  console.error("V2 suite crashed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

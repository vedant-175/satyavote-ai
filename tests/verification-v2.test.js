import { prisma } from "../lib/db/prisma";
import {
  validateAndAssessExtractionQuality,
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
} from "../lib/evidence/assess";
import { scoreFactCheckMatch } from "../lib/integrations/factcheck";
import { verifyPublisherHostname } from "../config/sources";
import { evaluateImageAttributionContext, analyzeImageSubmission } from "../lib/integrations/image";
import { assessElectionScope } from "../lib/domain/election-scope";
import {
  computeClaimScoreAndVerdict,
  reconcileJudgementWithDeterministicScoring,
} from "../lib/scoring/score";
import { runVerificationPipeline } from "../lib/pipeline/orchestrator";
import { findSimilarPublishedClaim } from "../lib/claims/matching";
import { generateEmbedding } from "../lib/ai/provider";
import { enqueuePipelineJob, processPipelineJob, isInngestConfigured } from "../lib/pipeline/queue";
import { submissionInputSchema } from "../lib/ai/schemas";

async function runV2VerificationTests() {
  console.log("==================================================");
  console.log("🧪 RUNNING V2.1 ADVERSARIAL & ARCHITECTURE AUDIT SUITE");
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
  check(boilerplateQuality.claims.length === 0 && boilerplateQuality.rejectedFragmentsCount === 1, "Unsplit multi-sentence article dump rejected cleanly");

  const nonCheckableGuard = validateAndAssessExtractionQuality({
    claims: [
      { text: "Did ECI announce new polling rules today?", checkable: true, type: "FACTUAL", language: "en", entities: ["ECI"] },
      { text: "Abki baar clean sweep!", checkable: true, type: "SLOGAN", language: "en", entities: [] },
      { text: "This party is terribly corrupt.", checkable: true, type: "OPINION", language: "en", entities: [] },
      { text: "Opposition will win 300 seats in 2029.", checkable: true, type: "PREDICTION", language: "en", entities: [] },
      { text: "Someone secretly rigged something yesterday there.", checkable: true, type: "AMBIGUOUS", language: "en", entities: [] },
      { text: "Polling cancelled", checkable: true, type: "INCOMPLETE", language: "en", entities: [] },
      { text: "ECI gives free helicopters to every voter (April Fools satire).", checkable: true, type: "SATIRE", language: "en", entities: [] },
    ],
  });
  check(nonCheckableGuard.claims.length === 7 && nonCheckableGuard.checkableCount === 0, "Questions, slogans, opinions, predictions, incomplete, satire & ambiguous claims forced to checkable=false");

  // --- CATEGORY B: ENGLISH-ONLY MODE ENFORCEMENT & FAIL-CLOSED REJECTION ---
  console.log("\n--- B. English-Only Enforcement & Fail-Closed Non-English Guard ---");
  const enPass = await normalizeToEnglish("Election Commission clarified that 12 photo IDs remain valid for polling.", "en");
  check(
    enPass.supported === true &&
      enPass.detectedLanguage === "en" &&
      enPass.translationStatus === "NOT_NEEDED" &&
      enPass.translationFailed === false,
    "English claim passes through cleanly with translationStatus=NOT_NEEDED"
  );

  check(
    submissionInputSchema.safeParse({ type: "TEXT", rawText: "Election Commission clarified polling timings.", language: "en" }).success &&
      !submissionInputSchema.safeParse({ type: "TEXT", rawText: "Election Commission clarified polling timings.", language: "hi" }).success &&
      !submissionInputSchema.safeParse({ type: "TEXT", rawText: "Election Commission clarified polling timings.", language: "pa" }).success &&
      !submissionInputSchema.safeParse({ type: "TEXT", rawText: "चुनाव आयोग ने मतदान रद्द किया है।", language: "en" }).success,
    "API submission schema accepts English ('en') and rejects Hindi/Punjabi tags and non-English scripts"
  );

  const nonEnSamples = [
    ["ta", "தேர்தல் ஆணையம் புதிய விதிகளை அறிவித்தது இல்லை."],
    ["te", "ఎన్నికల సంఘం కొత్త నిబంధనలు ప్రకటించింది కాదు."],
    ["bn", "নির্বাচন কমিশন নতুন নিয়ম ঘোষণা করেছে না।"],
    ["gu", "ચૂંટણી પંચે નવા નિયમો જાહેર કર્યા નથી."],
    ["kn", "ಚುನಾವಣಾ ಆಯೋಗ ಹೊಸ ನಿಯಮಗಳನ್ನು ಪ್ರಕಟಿಸಿಲ್ಲ."],
    ["ml", "തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ പുതിയ നിയമങ്ങൾ പ്രഖ്യാപിച്ചില്ല."],
    ["ur", "الیکشن کمیشن نے نئے قوانین کا اعلان نہیں کیا۔"],
    ["pa", "ਚੋਣ ਕਮਿਸ਼ਨ ਨੇ ਵੋਟਿੰਗ ਰੱਦ ਨਹੀਂ ਕੀਤੀ।"],
    ["hi", "चुनाव आयोग ने मतदान रद्द नहीं किया है।"],
  ];
  for (const [expectedLang, sample] of nonEnSamples) {
    const prof = analyzeLanguageProfile(sample);
    const rejected = await normalizeToEnglish(sample, expectedLang);
    const negCheck = validateTranslationFidelity(sample, "Election Commission cancelled polling.");
    check(
      prof.detectedLanguage === expectedLang &&
        rejected.supported === false &&
        rejected.translationStatus === "UNSUPPORTED_LANGUAGE" &&
        rejected.translationFailed === true &&
        !negCheck.valid,
      `Non-English script=${expectedLang} detected and rejected fail-closed in English-only mode`
    );
  }

  // Blocked automated verdict when non-English gate triggers
  const transBlockedArbitration = reconcileJudgementWithDeterministicScoring({
    llmJudgement: { verdict: "CONTRADICTED", confidence: 0.99, reasoning: "Overconfident.", usedEvidenceIds: ["ev-1"] },
    storedEvidence: [
      {
        id: "ev-1",
        kind: "OFFICIAL",
        sourceName: "ECI",
        url: "https://eci.gov.in/test",
        retrievalStatus: "RETRIEVED",
        exactPassage: "Official notice clarifying rules.",
        stance: "CONTRADICTS",
        isIndependent: true,
      },
    ],
    checkable: true,
    claimText: "Polling cancelled",
    translationStatus: "UNSUPPORTED_LANGUAGE",
    translationFailed: true,
    requiresTranslationReview: true,
  });
  check(
    transBlockedArbitration.verdict === "UNVERIFIED" && transBlockedArbitration.confidence === 0,
    "Unsupported non-English input propagates into deterministic arbitration and forbids automated verdict"
  );

  // --- CATEGORY C: MANDATORY 30+ ADVERSARIAL PROPOSITION & ENTAILMENT MATRIX ---
  console.log("\n--- C. Mandatory Adversarial Proposition & Entailment Cases ---");

  // Example A/B/C from Part 3.2
  const claimLucknow = { text: "ECI cancelled polling in Lucknow.", entities: ["ECI", "Lucknow"] };
  const evA = {
    id: "ev-luck-a",
    kind: "OFFICIAL",
    sourceName: "ECI",
    url: "https://eci.gov.in/lucknow-cancel",
    retrievalStatus: "RETRIEVED",
    title: "ECI Order: Polling cancelled in Lucknow constituency",
    exactPassage: "Election Commission of India announced cancellation of polling in Lucknow polling stations today.",
    stance: "NEUTRAL",
  };
  const evB = {
    id: "ev-luck-b",
    kind: "OFFICIAL",
    sourceName: "ECI",
    url: "https://eci.gov.in/lucknow-clarify",
    retrievalStatus: "RETRIEVED",
    title: "ECI Clarification on Lucknow Polling",
    exactPassage: "Election Commission clarified that polling was not cancelled in Lucknow and continues peacefully.",
    stance: "NEUTRAL",
  };
  const evC = {
    id: "ev-luck-c",
    kind: "OFFICIAL",
    sourceName: "ECI",
    url: "https://eci.gov.in/form6-lucknow",
    retrievalStatus: "RETRIEVED",
    title: "ECI Voter Registration Schedule Form 6 in Lucknow",
    exactPassage: "Citizens attaining age 18 in Lucknow may submit Form 6 applications at voter registration centers.",
    stance: "SUPPORTS",
  };
  const assessedABC = assessEvidenceSetForClaim(claimLucknow, [evA, evB, evC]);
  check(assessedABC[0].assessedStance === "SUPPORTS", "Lucknow Example A: direct cancellation announcement SUPPORTS");
  check(assessedABC[1].assessedStance === "CONTRADICTS", "Lucknow Example B: negation ('not cancelled') CONTRADICTS");
  check(assessedABC[2].assessedStance === "IRRELEVANT", "Lucknow Example C: Form 6 registration page marked IRRELEVANT despite ECI+Lucknow keywords");

  // Candidate name mismatch (Rajesh Sharma vs Ramesh Sharma)
  const candMismatch = assessEvidenceSetForClaim(
    { text: "Candidate Rajesh Sharma was disqualified by ECI in Agra.", entities: ["ECI", "Agra"] },
    [
      {
        id: "ev-cand",
        kind: "OFFICIAL",
        sourceName: "ECI",
        url: "https://eci.gov.in/agra",
        retrievalStatus: "RETRIEVED",
        title: "Disqualification order in Agra",
        exactPassage: "Candidate Ramesh Sharma was disqualified by ECI in Agra due to affidavit omission.",
        stance: "SUPPORTS",
      },
    ]
  )[0];
  check(candMismatch.assessedStance === "NEUTRAL" || candMismatch.assessedStance === "IRRELEVANT", "Different candidate with similar name (Rajesh vs Ramesh Sharma) rejected from SUPPORTS");

  // Numerical mismatch
  const numMismatch = assessEvidenceEntailment(
    { text: "VVPAT slip stays visible for 25 seconds after voting." },
    {
      id: "ev-num",
      kind: "OFFICIAL",
      sourceName: "ECI",
      url: "https://eci.gov.in/vvpat",
      retrievalStatus: "RETRIEVED",
      exactPassage: "Official ECI manual confirms VVPAT slip stays visible for 7 seconds before cutting into the box.",
      stance: "CONTRADICTS",
    }
  );
  check(numMismatch.stance === "CONTRADICTS", "Numerical mismatch (25 seconds vs 7 seconds) produces CONTRADICTS");

  // Date & Phase mismatch
  const phaseMismatch = assessEvidenceSetForClaim(
    { text: "Polling in Phase 3 Bihar constituencies postponed from May 7 to May 20." },
    [
      {
        id: "ev-phase",
        kind: "OFFICIAL",
        sourceName: "ECI",
        url: "https://eci.gov.in/phase1",
        retrievalStatus: "RETRIEVED",
        exactPassage: "Polling schedule for Phase 1 Bihar constituencies on April 19 proceeds normally.",
        stance: "CONTRADICTS",
      },
    ]
  )[0];
  check(phaseMismatch.assessedStance === "NEUTRAL" || phaseMismatch.assessedStance === "IRRELEVANT", "Different election phase (Phase 3 vs Phase 1) prevents false stance propagation");

  // Headline contradicting article body
  const headlineVsBody = assessEvidenceSetForClaim(
    { text: "EVMs were hacked in Ward 9 polling station today." },
    [
      {
        id: "ev-head",
        kind: "WEB",
        sourceName: "City Mirror",
        url: "https://citymirror.example.com/ward9",
        retrievalStatus: "RETRIEVED",
        title: "EVMs hacked in Ward 9 polling station? Social media erupts",
        exactPassage: "District returning officer confirmed EVMs were not hacked in Ward 9; viral report is completely false.",
        stance: "NEUTRAL",
      },
    ]
  )[0];
  check(headlineVsBody.assessedStance === "CONTRADICTS", "Headline contradicting verified article body follows body refutation (CONTRADICTS)");

  // Proposed rule vs implemented rule
  const proposedVsEnacted = assessEvidenceSetForClaim(
    { text: "Mandatory remote internet voting has been implemented nationwide for 2026 general elections." },
    [
      {
        id: "ev-prop",
        kind: "OFFICIAL",
        sourceName: "PIB",
        url: "https://pib.gov.in/remote-voting-proposal",
        retrievalStatus: "RETRIEVED",
        title: "Discussion paper on proposed remote voting",
        exactPassage: "Technical committee discussed a proposed draft concept for remote voting still under consultation; nothing enacted for 2026 elections.",
        stance: "SUPPORTS",
      },
    ]
  )[0];
  check(proposedVsEnacted.assessedStance !== "SUPPORTS", "Proposed/draft policy NEVER supports an implemented mandatory claim");

  // Double negative + sarcasm + conditional
  const dblNeg = assessEvidenceEntailment(
    { text: "Postal ballot counting occurs on scheduled counting day." },
    {
      id: "ev-dbl",
      kind: "OFFICIAL",
      sourceName: "ECI",
      url: "https://eci.gov.in/counting",
      retrievalStatus: "RETRIEVED",
      exactPassage: "Returning officers confirmed it is not impossible and clarified postal ballot counting is verified on counting day.",
      stance: "NEUTRAL",
    }
  );
  check(dblNeg.stance === "SUPPORTS", "Double negative ('not impossible... confirmed') does NOT invert to CONTRADICTS");

  // --- CATEGORY D: 5-TIER GOOGLE FACT CHECK & UNRESTRICTED AI OVERRIDE REMOVAL ---
  console.log("\n--- D. 5-Tier FactCheck Matching & Zero AI Overrides ---");
  const topicOnlyFc = scoreFactCheckMatch(
    "Bihar assembly election dates postponed to December 2026",
    "Maharashtra 2019 assembly polling dates postponed due to rains",
    "Fact Check: Maharashtra polls 2019"
  );
  check(topicOnlyFc.tier === "TOPIC_ONLY" && topicOnlyFc.canContributeToVerdict === false, "Topic-only mismatch excluded from verdict contribution");

  const partialFc = scoreFactCheckMatch(
    "Supreme Court cancelled postal ballot voting for senior citizens in Gujarat",
    "Supreme Court reviewed senior citizen postal voting guidelines",
    "Court review explainer"
  );
  check(["PARTIAL_MATCH", "TOPIC_ONLY", "NO_MATCH"].includes(partialFc.tier) && partialFc.canContributeToVerdict === false, "Partial/topic match excluded from verdict contribution");

  const exactFc = scoreFactCheckMatch(
    "Citizens without physical voter ID card cannot vote under any circumstances",
    "Citizens without physical voter ID card cannot vote under any circumstances",
    "Voter ID rule fact check"
  );
  check(exactFc.tier === "EXACT_MATCH" && exactFc.canContributeToVerdict === true, "Exact claim match achieves EXACT_MATCH & contributes to verdict");

  // LLM tries to promote NEUTRAL evidence to SUPPORTED or MISLEADING without proof -> MUST FAIL!
  const neutralPromotionBlocked = reconcileJudgementWithDeterministicScoring({
    llmJudgement: {
      verdict: "SUPPORTED",
      confidence: 0.96,
      reasoning: "LLM hallucinated support from neutral background article.",
      usedEvidenceIds: ["ev-n1"],
      evidenceAssessments: [{ evidenceId: "ev-n1", stance: "SUPPORTS", relevant: true }],
    },
    storedEvidence: [
      {
        id: "ev-n1",
        kind: "WEB",
        sourceName: "Daily News",
        url: "https://dailynews.example/neutral",
        retrievalStatus: "RETRIEVED",
        title: "Polling stations prepared for Saturday vote in Pune",
        exactPassage: "Officials set up tents and ramps at polling stations across Pune ahead of Saturday voting.",
        stance: "NEUTRAL",
        isIndependent: true,
      },
    ],
    checkable: true,
    claimText: "Over 50% of Pune EVMs failed during polling today.",
  });
  check(
    neutralPromotionBlocked.verdict === "UNVERIFIED",
    "LLM cannot promote neutral evidence to SUPPORTED even via evidenceAssessments hints"
  );

  const misleadingOverrideBlocked = reconcileJudgementWithDeterministicScoring({
    llmJudgement: {
      verdict: "MISLEADING",
      confidence: 0.89,
      reasoning: "LLM guessed MISLEADING without documented proof.",
      usedEvidenceIds: ["ev-n2"],
    },
    storedEvidence: [
      {
        id: "ev-n2",
        kind: "WEB",
        sourceName: "Press News",
        url: "https://press.example/ok",
        retrievalStatus: "RETRIEVED",
        exactPassage: "Voters queued peacefully at morning opening hour across state booths.",
        stance: "NEUTRAL",
        isIndependent: true,
      },
    ],
    checkable: true,
    claimText: "Voters queued peacefully at morning opening hour across state booths.",
  });
  check(
    misleadingOverrideBlocked.verdict !== "MISLEADING",
    "LLM cannot trigger MISLEADING override without documented distortion or media misattribution"
  );

  // Single authoritative official source CAN directly establish narrow official claim (§4.2)
  const singleOfficial = computeClaimScoreAndVerdict({
    text: "Supreme Court ruled electoral bonds scheme unconstitutional in February 2024.",
    checkable: true,
    evidence: [
      {
        id: "ev-sci",
        kind: "OFFICIAL",
        sourceName: "Supreme Court of India",
        url: "https://sci.gov.in/electoral-bonds-2024",
        retrievalStatus: "RETRIEVED",
        exactPassage: "Supreme Court struck down the electoral bonds scheme as unconstitutional in February 2024.",
        stance: "SUPPORTS",
        isIndependent: true,
      },
    ],
  });
  check(
    singleOfficial.verdict === "SUPPORTED" &&
      singleOfficial.confidence <= 0.74 &&
      singleOfficial.needsHumanReview === true &&
      singleOfficial.confidenceMeta?.kind === "INTERNAL_HEURISTIC_ESTIMATE",
    "Single primary official record is capped below highConfidence (< 0.80) & documents INTERNAL_HEURISTIC_ESTIMATE confidence"
  );

  // --- CATEGORY E: SYNDICATION, LOOKALIKE DOMAINS & STALE KNOWLEDGE REUSE ---
  console.log("\n--- E. Syndication, Lookalikes & Stale/Year-Mismatch Claim Reuse ---");
  const wireText =
    "New Delhi agency wire dispatch: District Election Officer held review meeting with counting staff in twenty wards on Wednesday afternoon ahead of tallying.";
  const synCluster = assessEvidenceClusterIndependence([
    { actualHostname: "outlet1.in", contentHash: "c1", exactPassage: wireText },
    { actualHostname: "outlet2.in", contentHash: "c2", exactPassage: wireText },
    { actualHostname: "outlet3.in", contentHash: "c3", exactPassage: wireText },
  ]);
  check(synCluster[0].isIndependent && !synCluster[1].isIndependent && !synCluster[2].isIndependent, "Syndicated wire articles count as single underlying source");
  check(!verifyPublisherHostname("https://eci-gov-verify.example.com", ["eci.gov.in"]).valid, "Lookalike ECI domain rejected");

  // Year mismatch blocks stale claim reuse from previous election
  const reuseUser = await prisma.user.upsert({
    where: { email: "v21.reviewer@satyavote.internal" },
    update: {},
    create: { name: "V21 Rev", email: "v21.reviewer@satyavote.internal", passwordHash: "x", role: "REVIEWER" },
  });
  const sub2019 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "ECI banned exit polls during 2019 General Election voting days.",
      status: "PUBLISHED",
      claims: {
        create: {
          text: "ECI banned exit polls during 2019 General Election voting days.",
          embedding: await generateEmbedding("ECI banned exit polls during 2019 General Election voting days."),
          aiVerdict: "SUPPORTED",
          aiConfidence: 0.65,
          finalVerdict: "SUPPORTED",
          reviewedById: reuseUser.id,
          publishedAt: new Date(),
          topic: "Counting & Results",
          state: "National",
          evidence: {
            create: {
              kind: "OFFICIAL",
              sourceName: "ECI",
              url: "https://eci.gov.in/2019",
              snippet: "ECI exit poll ban 2019.",
              stance: "SUPPORTS",
              retrievalStatus: "MOCK_VERIFIED",
              contentHash: "a".repeat(64),
            },
          },
        },
      },
    },
    include: { claims: true },
  });
  const claim2026Emb = await generateEmbedding("ECI banned exit polls during 2026 General Election voting days.");
  const reuseYearBlock = await findSimilarPublishedClaim(claim2026Emb, 0.5, sub2019.claims[0].id, {
    topic: "Counting & Results",
    state: "National",
    claimText: "ECI banned exit polls during 2026 General Election voting days.",
  });
  check(reuseYearBlock.matchFound === false, "Old 2019 verified claim is NOT reused blindly for 2026 election claim");

  // --- CATEGORY F: WORKER LEASE FENCING & QUEUE RELIABILITY (DB CONCURRENCY TEST) ---
  console.log("\n--- F. Worker Lease Ownership & Fencing Concurrency ---");
  check(!isInngestConfigured() || process.env.INNGEST_CONSUMER_ENABLED === "true", "Inngest disabled unless consumer flag is enabled");

  const raceSub = await prisma.submission.create({
    data: { type: "TEXT", rawText: "ECI requires voter roll enrollment before voting in India.", status: "RECEIVED" },
  });
  const enq = await enqueuePipelineJob(raceSub.id);
  const jobId = enq.job.id;

  // Simulate Worker A starting and losing its lease to Worker B midway through execution
  const fencingResult = await processPipelineJob(jobId, {
    workerId: "worker-stale-A",
    runner: async () => {
      // Midway through Worker A execution, simulate Worker B stealing the expired lease in DB
      await prisma.pipelineJob.update({
        where: { id: jobId },
        data: { lockOwner: "worker-new-B", status: "RUNNING" },
      });
      return { success: true };
    },
  });
  const jobAfterFence = await prisma.pipelineJob.findUnique({ where: { id: jobId } });
  check(
    fencingResult.leaseLost === true && jobAfterFence?.lockOwner === "worker-new-B",
    "Expired Worker A cannot overwrite COMPLETED/lockOwner after Worker B claimed lease"
  );

  // Test two competing workers claiming the same fresh job simultaneously -> only 1 succeeds!
  const freshSub = await prisma.submission.create({
    data: { type: "TEXT", rawText: "Voter identity rules check.", status: "RECEIVED" },
  });
  const freshEnq = await enqueuePipelineJob(freshSub.id);
  const [w1, w2] = await Promise.all([
    processPipelineJob(freshEnq.job.id, { workerId: "w1", runner: async () => ({ success: true }) }),
    processPipelineJob(freshEnq.job.id, { workerId: "w2", runner: async () => ({ success: true }) }),
  ]);
  const winners = [w1, w2].filter((r) => r.success).length;
  const skipped = [w1, w2].filter((r) => r.skipped).length;
  check(winners === 1 && skipped === 1, "Two concurrent workers claiming same job result in exactly 1 winner & 1 skipped");

  // --- CATEGORY G: IMAGE CONTEXT & EMPTY EXTRACTION / FAILED TRANSLATION E2E ---
  console.log("\n--- G. Image Attribution & Safe Failure Propagation ---");
  const honestArchival = evaluateImageAttributionContext({
    userProvidedHint: "Archival 2019 Lok Sabha booth photograph",
    ocrText: "Lok Sabha 2019",
    reverseSearch: { isRecycledMedia: true, earliestAppearanceDate: "2019-04-18", matches: [] },
    exif: { captureDate: "2019-04-18" },
  });
  const false2026 = evaluateImageAttributionContext({
    userProvidedHint: "Breaking 2026 booth capture today!",
    ocrText: "2026 ELECTION BOOTH",
    reverseSearch: { isRecycledMedia: true, earliestAppearanceDate: "2019-04-18", matches: [] },
    exif: { captureDate: "2019-04-18" },
  });
  check(!honestArchival.attributionContradicted && false2026.attributionContradicted, "Honest 2019 photo not flagged; falsely framed 2026 event flagged");

  const emptySub = await prisma.submission.create({
    data: { type: "TEXT", rawText: "??? ... ###", language: "en", status: "RECEIVED" },
  });
  const emptyRun = await runVerificationPipeline(emptySub.id);
  check(emptyRun.claimsCount === 0 && emptyRun.status === "IN_REVIEW", "Empty/gibberish submission stages IN_REVIEW with 0 fabricated claims");

  // --- CATEGORY H: STRICT ELECTION-DOMAIN FILTERING (TEXT & IMAGE AUTO-REJECTION) ---
  console.log("\n--- H. Strict Election-Domain Filtering & Auto-Rejection ---");
  const validScope = await assessElectionScope("ECI confirmed VVPAT paper slips stay visible for 7 seconds.", {
    sourceType: "TEXT",
  });
  const tvPollScope = await assessElectionScope("Vote for your favorite singer in the Indian Idol TV singing fan poll tonight.", {
    sourceType: "TEXT",
  });
  check(validScope.isElectionRelated === true && tvPollScope.isElectionRelated === false, "Genuine election claim passes scope gate while entertainment fan poll is rejected");

  const offTopicTextSub = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Bitcoin surged past 100000 dollars while the cricket team won the T20 match.",
      language: "en",
      status: "RECEIVED",
    },
  });
  const offTopicTextRun = await runVerificationPipeline(offTopicTextSub.id);
  const offTopicTextDb = await prisma.submission.findUnique({ where: { id: offTopicTextSub.id } });
  check(
    offTopicTextRun.rejected === true &&
      offTopicTextRun.status === "REJECTED" &&
      offTopicTextRun.claimsCount === 0 &&
      offTopicTextDb?.status === "REJECTED",
    "Non-election TEXT submission is automatically rejected (status=REJECTED, claims=0)"
  );

  const offTopicImgPayload =
    "data:image/png;base64," + Buffer.from("Cute golden retriever puppy sleeping on sofa with pizza box").toString("base64");
  const offTopicImgAnalysis = await analyzeImageSubmission(offTopicImgPayload, "Look at my cute puppy photo");
  const hintedOffTopicImgAnalysis = await analyzeImageSubmission(offTopicImgPayload, "Official ECI election circular about voting");
  check(
    offTopicImgAnalysis.isElectionRelated === false &&
      offTopicImgAnalysis.flags.some((f) => f.includes("Rejected")) &&
      hintedOffTopicImgAnalysis.isElectionRelated === false,
    "Non-election pasted/uploaded image is flagged out-of-scope and cannot be rescued by user hint alone"
  );

  const offTopicImgSub = await prisma.submission.create({
    data: {
      type: "IMAGE",
      imageUrl: offTopicImgPayload,
      rawText: "Cute puppy on sofa",
      language: "en",
      status: "RECEIVED",
    },
  });
  const offTopicImgRun = await runVerificationPipeline(offTopicImgSub.id);
  const offTopicImgDb = await prisma.submission.findUnique({ where: { id: offTopicImgSub.id } });
  const offTopicImgAudit = await prisma.auditLog.findFirst({
    where: { entityId: offTopicImgSub.id, event: "SUBMISSION_AUTO_REJECTED" },
  });
  check(
    offTopicImgRun.rejected === true &&
      offTopicImgRun.status === "REJECTED" &&
      offTopicImgRun.claimsCount === 0 &&
      offTopicImgDb?.status === "REJECTED" &&
      Boolean(offTopicImgAudit),
    "Non-election IMAGE submission is automatically rejected by AI engine with audit trail"
  );

  // Cleanup DB test fixtures cleanly
  await prisma.submission
    .deleteMany({
      where: {
        id: {
          in: [sub2019.id, raceSub.id, freshSub.id, emptySub.id, offTopicTextSub.id, offTopicImgSub.id],
        },
      },
    })
    .catch(() => {});
  await prisma.user.delete({ where: { id: reuseUser.id } }).catch(() => {});

  console.log("\n==================================================");
  console.log(`V2.1 ADVERSARIAL SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  await prisma.$disconnect();
  if (failed > 0) process.exit(1);
  process.exit(0);
}

runV2VerificationTests().catch(async (err) => {
  console.error("V2.1 test crashed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

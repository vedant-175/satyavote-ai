import { NextRequest } from "next/server";
import { prisma } from "../lib/db/prisma";
import {
  normalizeClaimProposition,
  evaluateClaimPropositionPair,
  detectDuplicateClaims,
} from "../lib/claims/matching";
import {
  getClaimSupportStatus,
  addClaimSupport,
  removeClaimSupport,
  linkSubmissionToCanonicalClaim,
  listDuplicatesForReviewer,
  resolveDuplicateMatch,
} from "../lib/claims/support";
import { generateEmbedding, MOCK_EMBEDDING_MODEL } from "../lib/ai/provider";
import { POST as supportPostRoute } from "../app/api/claims/[id]/support/route";
import { POST as dupCheckPostRoute } from "../app/api/claims/check-duplicates/route";
import { computeClaimScoreAndVerdict } from "../lib/scoring/score";

async function runDuplicateAndSupportTests() {
  console.log("========================================================");
  console.log("🧪 RUNNING DUPLICATE DETECTION & +1 SUPPORT TEST SUITE");
  console.log("========================================================\n");

  let passed = 0;
  let failed = 0;
  function assert(cond, label) {
    if (cond) {
      console.log(`  ✅ PASS: ${label}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${label}`);
      failed++;
    }
  }

  const ts = Date.now();
  const user1 = await prisma.user.create({
    data: { name: "Supporter 1", email: `sup1.${ts}@test.local`, passwordHash: "h", role: "SUBMITTER" },
  });
  const user2 = await prisma.user.create({
    data: { name: "Supporter 2", email: `sup2.${ts}@test.local`, passwordHash: "h", role: "SUBMITTER" },
  });
  const reviewer = await prisma.user.create({
    data: { name: "Reviewer Dup", email: `revdup.${ts}@test.local`, passwordHash: "h", role: "REVIEWER" },
  });

  const seedSubmissions = [];

  try {
    // --- 1. Proposition Pair Safeguards (Pure NLU) ---
    console.log("--- 1. Duplicate Safeguards (Contradictions, Years, Places, Numbers) ---");

    const norm = normalizeClaimProposition(
      "Viral message claims that: Citizens without physical voter ID cannot vote!"
    );
    assert(
      norm === "Citizens without physical voter ID cannot vote!",
      "Normalization strips superficial viral prefix while preserving negation & core proposition"
    );

    const contradictOutcome = evaluateClaimPropositionPair(
      "Candidate A won the election in Lucknow 2024.",
      "Candidate A lost the election in Lucknow 2024."
    );
    assert(
      !contradictOutcome.compatible && contradictOutcome.contradictionDetected,
      "Contradictory outcomes (Candidate A won vs Candidate A lost) rejected & flagged"
    );

    const contradictPolarity = evaluateClaimPropositionPair(
      "ECI cancelled polling in Lucknow constituency.",
      "ECI did not cancel polling in Lucknow constituency."
    );
    assert(
      !contradictPolarity.compatible && contradictPolarity.contradictionDetected,
      "Opposite factual polarity (cancelled vs did not cancel) rejected"
    );

    const diffYear = evaluateClaimPropositionPair(
      "Mumbai polling booth timings extended till 7 PM in 2024.",
      "Mumbai polling booth timings extended till 7 PM in 2019."
    );
    assert(
      !diffYear.compatible && diffYear.conflictReason === "DIFFERENT_ELECTION_YEAR",
      "Different election years (2024 vs 2019) rejected"
    );

    const diffCity = evaluateClaimPropositionPair(
      "VVPAT slips jammed across 5 booths in Mumbai today.",
      "VVPAT slips jammed across 5 booths in Pune today."
    );
    assert(
      !diffCity.compatible && diffCity.conflictReason === "DIFFERENT_CONSTITUENCY_OR_STATE",
      "Different constituencies/cities in same state (Mumbai vs Pune) rejected"
    );

    const diffDate = evaluateClaimPropositionPair(
      "Bihar Lok Sabha Phase 3 voting shifted to May 20.",
      "Bihar Lok Sabha Phase 3 voting shifted to May 7."
    );
    assert(
      !diffDate.compatible && diffDate.conflictReason === "DIFFERENT_DATE",
      "Different calendar dates (May 20 vs May 7) rejected"
    );

    const diffPercent = evaluateClaimPropositionPair(
      "EVMs showing 99% battery carry pre-loaded votes.",
      "EVMs showing 74% battery carry pre-loaded votes."
    );
    assert(
      !diffPercent.compatible && diffPercent.conflictReason === "DIFFERENT_QUANTITY",
      "Different percentages (99% vs 74%) rejected"
    );

    const sharedKeywordOnly = evaluateClaimPropositionPair(
      "Candidate Rajesh Sharma held a massive roadshow in Agra.",
      "Candidate Rajesh Sharma filed nomination affidavit papers in Agra."
    );
    assert(
      !sharedKeywordOnly.compatible,
      "Same candidate + city but unrelated factual actions NOT falsely merged"
    );

    // --- 2. End-to-End DB Duplicate Detection (Exact, Paraphrase, Possible, Negative) ---
    console.log("\n--- 2. Semantic + Proposition Database Matching ---");
    const canonA = "Citizens without physical voter ID card cannot vote under any circumstances in general elections.";
    const embA = await generateEmbedding(canonA);
    const subCanonA = await prisma.submission.create({
      data: {
        type: "TEXT",
        rawText: canonA,
        status: "PUBLISHED",
        submitterId: user1.id,
          claims: {
            create: {
              text: canonA,
              embedding: embA,
              embeddingModel: MOCK_EMBEDDING_MODEL,
              embeddingDim: embA.length,
            aiVerdict: "CONTRADICTED",
            aiConfidence: 0.94,
            finalVerdict: "CONTRADICTED",
            finalNote: "ECI permits 12 alternative photo IDs.",
            reviewedById: reviewer.id,
            publishedAt: new Date(),
            topic: "Voter Identification & Rolls",
            state: "National",
            repeatCount: 1,
          },
        },
      },
      include: { claims: true },
    });
    seedSubmissions.push(subCanonA.id);
    const claimA = subCanonA.claims[0];

    const rejectedDraftSub = await prisma.submission.create({
      data: {
        type: "TEXT",
        rawText: "Rejected off-topic sports item.",
        status: "REJECTED",
        submitterId: user1.id,
        claims: {
          create: {
            text: "Rejected draft claim text.",
            checkable: false,
            aiVerdict: "NOT_CHECKABLE",
          },
        },
      },
      include: { claims: true },
    });
    seedSubmissions.push(rejectedDraftSub.id);
    const rejectedClaim = rejectedDraftSub.claims[0];

    const exactCheck = await detectDuplicateClaims({
      text: "Breaking: Citizens without physical voter ID card cannot vote under any circumstances in general elections.",
      userId: user1.id,
    });
    assert(
      exactCheck.matchOutcome === "HIGH_CONFIDENCE" && exactCheck.matches[0]?.claimId === claimA.id,
      "Exact duplicate with superficial 'Breaking:' prefix detects HIGH_CONFIDENCE match"
    );

    const paraphraseCheck = await detectDuplicateClaims({
      text: "Electors who do not have a physical voter ID card are prohibited from voting in general elections.",
      userId: user1.id,
    });
    assert(
      ["HIGH_CONFIDENCE", "POSSIBLE"].includes(paraphraseCheck.matchOutcome) &&
        paraphraseCheck.matches.some((m) => m.claimId === claimA.id),
      "Rephrased claim ('Electors... prohibited from voting') surfaces canonical match cleanly"
    );

    const contradictedCheck = await detectDuplicateClaims({
      text: "Citizens without physical voter ID card can vote using alternative photo IDs in general elections.",
      userId: user1.id,
    });
    assert(
      !contradictedCheck.matches.some((m) => m.claimId === claimA.id) &&
        contradictedCheck.contradictionsBlocked >= 1,
      "Opposite-polarity claim does NOT match canonical claim & logs contradictionsBlocked"
    );

    // Candidate B uncertain match test
    const canonB = "EVM VVPAT paper slips in Pune Ward 5 polling booths suffered rain dampness during Phase 2.";
    const embB = await generateEmbedding(canonB);
    const subCanonB = await prisma.submission.create({
      data: {
        type: "TEXT",
        rawText: canonB,
        status: "AI_SUGGESTED",
        submitterId: user1.id,
          claims: {
            create: {
              text: canonB,
              embedding: embB,
              embeddingModel: MOCK_EMBEDDING_MODEL,
              embeddingDim: embB.length,
            aiVerdict: "UNVERIFIED",
            aiConfidence: 0.25,
            topic: "EVM & Voting Technology",
            state: "Maharashtra",
            repeatCount: 1,
          },
        },
      },
      include: { claims: true },
    });
    seedSubmissions.push(subCanonB.id);
    const claimB = subCanonB.claims[0];

    const possibleCheck = await detectDuplicateClaims({
      text: "Polling booths in Pune reported wet VVPAT paper slips during Phase 2 voting.",
      userId: user1.id,
    });
    assert(
      possibleCheck.matches.length >= 1 &&
        possibleCheck.matches.length <= 3 &&
        possibleCheck.matches.some((m) => m.claimId === claimB.id),
      "Possible/uncertain match returns up to 3 inspectable candidates including AI_SUGGESTED claim"
    );

    // --- 3. Community +1 Support Security & Concurrency ---
    console.log("\n--- 3. Community +1 Support, Idempotency & Concurrency ---");

    const anonSupportRes = await supportPostRoute(
      new NextRequest(`http://localhost:3000/api/claims/${claimA.id}/support`, { method: "POST" }),
      { params: Promise.resolve({ id: claimA.id }) }
    );
    assert(anonSupportRes.status === 401, "Unauthenticated POST /api/claims/[id]/support rejected with 401");

    const anonDupRes = await dupCheckPostRoute(
      new NextRequest("http://localhost:3000/api/claims/check-duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "TEXT", text: canonA }),
      })
    );
    assert(anonDupRes.status === 401, "Unauthenticated POST /api/claims/check-duplicates rejected with 401");

    const invalidClaimVote = await addClaimSupport({ claimId: "nonexistent-claim-id", userId: user1.id });
    assert(invalidClaimVote.status === 404, "Voting on nonexistent claim ID rejected with 404");

    const rejectedClaimVote = await addClaimSupport({ claimId: rejectedClaim.id, userId: user1.id });
    assert(rejectedClaimVote.status === 404, "Voting on uncheckable/rejected claim blocked with 404");

    const firstVote = await addClaimSupport({ claimId: claimA.id, userId: user1.id });
    assert(
      firstVote.status === 200 && firstVote.data.supportCount === 1 && firstVote.data.userSupported === true && !firstVote.data.alreadySupported,
      "First +1 vote succeeds (supportCount = 1, userSupported = true)"
    );

    const repeatVote = await addClaimSupport({ claimId: claimA.id, userId: user1.id });
    assert(
      repeatVote.status === 200 && repeatVote.data.supportCount === 1 && repeatVote.data.alreadySupported === true,
      "Repeated +1 from same user blocked from inflating count (stays 1)"
    );

    // Concurrent +1 burst by user2 -> must count exactly +1 once (total 2)!
    await Promise.all([
      addClaimSupport({ claimId: claimA.id, userId: user2.id }),
      addClaimSupport({ claimId: claimA.id, userId: user2.id }),
      addClaimSupport({ claimId: claimA.id, userId: user2.id }),
      addClaimSupport({ claimId: claimA.id, userId: user2.id }),
    ]);
    const afterConcurrent = await getClaimSupportStatus({ claimId: claimA.id, userId: user2.id });
    assert(
      afterConcurrent.data.supportCount === 2 && afterConcurrent.data.userSupported === true,
      "Concurrent +1 requests from same user safely collapse via DB unique constraint (total = 2)"
    );

    const withdrawn = await removeClaimSupport({ claimId: claimA.id, userId: user1.id });
    assert(
      withdrawn.status === 200 && withdrawn.data.supportCount === 1 && withdrawn.data.userSupported === false,
      "User withdrawal cleanly decrements support count to 1"
    );

    // Verify verdict/score independence from community support
    const scoreCheck = computeClaimScoreAndVerdict({
      text: canonB,
      checkable: true,
      evidence: [],
      supportCount: 500,
    });
    assert(
      scoreCheck.verdict === "UNVERIFIED" && scoreCheck.confidence === 0,
      "Community support count (+500) NEVER affects AI verdict or confidence score"
    );

    // --- 4. Duplicate Linking & Reviewer Resolution / Unlinking ---
    console.log("\n--- 4. Duplicate Submission Linking & Reviewer Unlink ---");
    const linkRes = await linkSubmissionToCanonicalClaim({
      user: user1,
      type: "TEXT",
      rawText: "Viral claim says voter ID mandatory without alternatives.",
      canonicalClaimId: claimA.id,
      similarityScore: 0.78,
      matchType: "POSSIBLE",
      matchReason: "Same voter ID proposition.",
      alsoSupport: true,
    });
    assert(linkRes.status === 201 && Boolean(linkRes.data.duplicateLink?.id), "Submission linked to canonical claim cleanly");
    seedSubmissions.push(linkRes.data.submissionId);

    const linkedClaimsCount = await prisma.claim.count({ where: { submissionId: linkRes.data.submissionId } });
    assert(linkedClaimsCount === 0, "No redundant duplicate independent Claim row created when linking");

    const revQueue = await listDuplicatesForReviewer({ status: "PENDING_CONFIRMATION" });
    assert(
      revQueue.duplicates.some((d) => d.id === linkRes.data.duplicateLink.id),
      "Uncertain duplicate link appears in Reviewer duplicate review queue"
    );

    const unlinkRes = await resolveDuplicateMatch({
      duplicateId: linkRes.data.duplicateLink.id,
      reviewerId: reviewer.id,
      action: "UNLINK",
      note: "Distinct regional exception context; unlink for standalone verification.",
    });
    assert(
      unlinkRes.status === 200 && unlinkRes.data.duplicate.status === "UNLINKED",
      "Reviewer cleanly unlinks incorrect duplicate match with audit trail"
    );

    const preservedSub = await prisma.submission.findUnique({ where: { id: linkRes.data.submissionId } });
    assert(preservedSub !== null, "Original submission preserved after unlinking");
  } finally {
    await prisma.auditLog.deleteMany({ where: { actorId: { in: [user1.id, user2.id, reviewer.id] } } });
    await prisma.submission.deleteMany({ where: { id: { in: seedSubmissions } } });
    await prisma.user.deleteMany({ where: { id: { in: [user1.id, user2.id, reviewer.id] } } });
    await prisma.$disconnect();
  }

  console.log("\n========================================================");
  console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("========================================================\n");
  if (failed > 0) process.exit(1);
}

runDuplicateAndSupportTests().catch((err) => {
  console.error("Duplicate & support tests crashed:", err);
  process.exit(1);
});

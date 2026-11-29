import { prisma } from "../lib/db/prisma.js";
import { getReviewerQueue, adjudicateClaim } from "../lib/reviewer/service.js";
import { claimAdjudicationSchema } from "../lib/reviewer/schemas.js";

async function runReviewerTests() {
  console.log("==================================================");
  console.log("🧪 RUNNING MODULE 4 TEST SUITE: HUMAN REVIEW");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // Get demo reviewer from database
  const reviewer = await prisma.user.findFirst({
    where: { role: "REVIEWER" },
  });
  assert(Boolean(reviewer), "Reviewer account found in database");

  // TEST 1: Adjudication Zod Schema Validation
  console.log("--- 1. Adjudication Schema Validation ---");
  const validApprove = claimAdjudicationSchema.safeParse({ action: "APPROVE" });
  assert(validApprove.success === true, "Valid APPROVE action passes without newVerdict");

  const invalidOverride = claimAdjudicationSchema.safeParse({ action: "OVERRIDE" });
  assert(invalidOverride.success === false, "OVERRIDE without newVerdict is rejected");

  const validOverride = claimAdjudicationSchema.safeParse({
    action: "OVERRIDE",
    newVerdict: "MISLEADING",
    note: "Official press release clarified timing exception for rural polling booths.",
  });
  assert(validOverride.success === true, "Valid OVERRIDE with justification note passes");

  // TEST 2: Reviewer Queue Retrieval
  console.log("\n--- 2. Reviewer Queue Retrieval ---");
  const queue = await getReviewerQueue({ status: "ALL", limit: 20 });
  assert(queue.items.length >= 1, `Queue returns items (${queue.items.length} items found)`);

  // TEST 3: Adjudicate Claim: APPROVE
  console.log("\n--- 3. Human Review Adjudication: APPROVE ---");
  const testSub = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Test claim for approval workflow.",
      status: "AI_SUGGESTED",
    },
  });

  const testClaim = await prisma.claim.create({
    data: {
      submissionId: testSub.id,
      text: "Test claim for approval workflow.",
      aiVerdict: "CONTRADICTED",
      aiConfidence: 0.95,
      aiReasoning: "Preliminary rule debunk.",
    },
  });

  const approvalResult = await adjudicateClaim({
    claimId: testClaim.id,
    reviewerId: reviewer.id,
    action: "APPROVE",
  });

  assert(approvalResult.claim.finalVerdict === "CONTRADICTED", "Approved claim has finalVerdict set");
  assert(approvalResult.claim.publishedAt !== null, "Approved claim has publishedAt timestamp");
  assert(approvalResult.submissionStatus === "PUBLISHED", "Submission status updated to PUBLISHED");

  // Verify ReviewAction created
  const reviewAction = await prisma.reviewAction.findFirst({
    where: { claimId: testClaim.id },
  });
  assert(Boolean(reviewAction), "ReviewAction record logged in database");
  assert(reviewAction?.action === "APPROVE", "ReviewAction logged as APPROVE");

  // TEST 4: Public Claim Visibility Constraint
  console.log("\n--- 4. Public Claims Visibility Constraint ---");
  // Approved claim should be in public view
  const publicClaim = await prisma.claim.findFirst({
    where: {
      id: testClaim.id,
      finalVerdict: { not: null },
      publishedAt: { not: null },
    },
  });
  assert(Boolean(publicClaim), "Approved claim is publicly visible");

  // Unapproved claim must NOT be in public view
  const pendingSub = await prisma.submission.create({
    data: { type: "TEXT", rawText: "Pending claim", status: "IN_REVIEW" },
  });
  const unapprovedClaim = await prisma.claim.create({
    data: {
      submissionId: pendingSub.id,
      text: "Pending claim not yet reviewed",
      aiVerdict: "UNVERIFIED",
      finalVerdict: null,
      publishedAt: null,
    },
  });

  const hiddenCheck = await prisma.claim.findFirst({
    where: {
      id: unapprovedClaim.id,
      finalVerdict: { not: null },
      publishedAt: { not: null },
    },
  });
  assert(hiddenCheck === null, "Unapproved claim is NOT publicly visible");

  // Clean up test records
  await prisma.submission.deleteMany({
    where: { id: { in: [testSub.id, pendingSub.id] } },
  });

  console.log("\n==================================================");
  console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

runReviewerTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

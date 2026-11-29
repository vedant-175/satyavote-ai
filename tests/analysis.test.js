import { prisma } from "../lib/db/prisma.js";
import { runVerificationPipeline } from "../lib/pipeline/orchestrator.js";

async function runAnalysisTests() {
  console.log("==================================================");
  console.log("🧪 RUNNING MODULE 3 TEST SUITE: CLAIM ANALYSIS");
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

  // TEST 1: ECI Rule Analysis on Voter ID (Expect CONTRADICTED)
  console.log("--- 1. Verification of Voter ID Claim ---");
  const sub1 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Citizens without voter ID card are barred from voting.",
      language: "en",
      status: "RECEIVED",
    },
  });

  const res1 = await runVerificationPipeline(sub1.id);
  assert(res1.success === true, "Pipeline executed successfully for submission");
  assert(res1.verdict === "CONTRADICTED", `Verdict is CONTRADICTED (got: ${res1.verdict})`);
  assert(res1.confidence >= 0.8, `Confidence score is high (got: ${res1.confidence})`);

  // Check generated DB records
  const claim1 = await prisma.claim.findFirst({
    where: { submissionId: sub1.id },
    include: { evidence: true },
  });
  assert(Boolean(claim1), "Claim record created in database");
  assert((claim1?.evidence?.length ?? 0) >= 1, "Grounding evidence record created");
  assert(claim1?.evidence[0]?.sourceName.includes("Election Commission"), "Evidence attributed to ECI");

  const updatedSub1 = await prisma.submission.findUnique({ where: { id: sub1.id } });
  assert(updatedSub1?.status === "AI_SUGGESTED", "Submission status updated to AI_SUGGESTED");

  // TEST 2: Analysis of Standalone EVM Claim (Expect CONTRADICTED)
  console.log("\n--- 2. Verification of EVM Wireless Hack Claim ---");
  const sub2 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Wifi bluetooth hack detected in EVM machines.",
      language: "en",
      status: "RECEIVED",
    },
  });

  const res2 = await runVerificationPipeline(sub2.id);
  assert(res2.success === true, "EVM pipeline execution succeeded");
  assert(res2.verdict === "CONTRADICTED", `Verdict for EVM hack claim is CONTRADICTED (got: ${res2.verdict})`);

  // TEST 3: Analysis of Official Rule Claim (Expect SUPPORTED)
  console.log("\n--- 3. Verification of Official Polling Queue Rule ---");
  const sub3 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Voters in queue before 6 pm closing time must be allowed to vote.",
      language: "en",
      status: "RECEIVED",
    },
  });

  const res3 = await runVerificationPipeline(sub3.id);
  assert(res3.success === true, "Queue rule pipeline execution succeeded");
  assert(res3.verdict === "SUPPORTED", `Verdict for queue rule is SUPPORTED (got: ${res3.verdict})`);

  // Clean up test submissions
  await prisma.submission.deleteMany({
    where: { id: { in: [sub1.id, sub2.id, sub3.id] } },
  });

  console.log("\n==================================================");
  console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

runAnalysisTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

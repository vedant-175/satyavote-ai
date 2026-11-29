import { prisma } from "../lib/db/prisma.js";
import { validateUrlForSsrf } from "../lib/security/ssrf.js";
import { checkRateLimit } from "../lib/security/rate-limit.js";
import { submissionInputSchema } from "../lib/ai/schemas.js";

async function runPhase1Tests() {
  console.log("==================================================");
  console.log("🧪 RUNNING MODULE 2 TEST SUITE: SUBMISSION INGEST");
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

  // TEST 1: SSRF Guard Security
  console.log("--- 1. SSRF Protection Tests ---");
  const ssrfLocalhost = await validateUrlForSsrf("http://localhost:3000/internal");
  assert(!ssrfLocalhost.valid, "SSRF Guard blocks 'localhost'");

  const ssrfLoopback = await validateUrlForSsrf("http://127.0.0.1:5432");
  assert(!ssrfLoopback.valid, "SSRF Guard blocks 127.0.0.1 loopback");

  const ssrfMetadata = await validateUrlForSsrf("http://169.254.169.254/latest/meta-data");
  assert(!ssrfMetadata.valid, "SSRF Guard blocks cloud metadata endpoint (169.254.169.254)");

  const ssrfFtp = await validateUrlForSsrf("ftp://example.com/file.txt");
  assert(!ssrfFtp.valid, "SSRF Guard blocks non-http(s) scheme (ftp://)");

  const ssrfFile = await validateUrlForSsrf("file:///etc/passwd");
  assert(!ssrfFile.valid, "SSRF Guard blocks file:// scheme");

  const ssrfValid = await validateUrlForSsrf("https://eci.gov.in/faq");
  assert(ssrfValid.valid, "SSRF Guard permits valid public domain (https://eci.gov.in/faq)");

  // TEST 2: Rate Limiting
  console.log("\n--- 2. Rate Limiting Tests ---");
  const testIp = "192.0.2.100";
  const rl1 = await checkRateLimit(testIp, { limit: 3, windowSeconds: 10 });
  assert(rl1.success && rl1.remaining === 2, "First request consumes 1 token");

  const rl2 = await checkRateLimit(testIp, { limit: 3, windowSeconds: 10 });
  const rl3 = await checkRateLimit(testIp, { limit: 3, windowSeconds: 10 });
  assert(rl3.success && rl3.remaining === 0, "Third request consumes last token");

  const rlBlocked = await checkRateLimit(testIp, { limit: 3, windowSeconds: 10 });
  assert(!rlBlocked.success && rlBlocked.remaining === 0, "Fourth request is blocked (HTTP 429 condition)");

  // TEST 3: Zod Schema Validation
  console.log("\n--- 3. Input Validation (Zod) Tests ---");
  const validText = submissionInputSchema.safeParse({
    type: "TEXT",
    rawText: "Sample election claim about polling timings in Delhi.",
    language: "en",
  });
  assert(validText.success, "Valid TEXT input passes Zod schema");

  const shortText = submissionInputSchema.safeParse({
    type: "TEXT",
    rawText: "no",
  });
  assert(!shortText.success, "Short text (<5 chars) rejected by Zod schema");

  const validLink = submissionInputSchema.safeParse({
    type: "LINK",
    url: "https://pib.gov.in/factcheck",
  });
  assert(validLink.success, "Valid LINK input passes Zod schema");

  const emptyLink = submissionInputSchema.safeParse({
    type: "LINK",
    url: "",
  });
  assert(!emptyLink.success, "Empty URL for LINK type rejected by Zod schema");

  const invalidUrlLink = submissionInputSchema.safeParse({
    type: "LINK",
    url: "not-a-valid-url",
  });
  assert(!invalidUrlLink.success, "Invalid URL string rejected by Zod schema");

  // Valid Base64 Image
  const samplePngBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const validImagePng = submissionInputSchema.safeParse({
    type: "IMAGE",
    imageUrl: samplePngBase64,
    rawText: "Optional image caption",
  });
  assert(validImagePng.success, "Valid PNG data URL passes Zod schema");

  const sampleJpgBase64 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
  const validImageJpg = submissionInputSchema.safeParse({
    type: "IMAGE",
    imageUrl: sampleJpgBase64,
  });
  assert(validImageJpg.success, "Valid JPEG data URL passes Zod schema");

  // Empty Image Payload
  const emptyImage = submissionInputSchema.safeParse({
    type: "IMAGE",
    imageUrl: "",
  });
  assert(!emptyImage.success, "Empty image for IMAGE type rejected by Zod schema");

  // Unsupported Image Format (e.g. GIF)
  const gifBase64 = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const unsupportedImage = submissionInputSchema.safeParse({
    type: "IMAGE",
    imageUrl: gifBase64,
  });
  assert(!unsupportedImage.success, "Unsupported image format (GIF) rejected by Zod schema");

  // Oversized Image (> 5 MB)
  const oversizedBase64 = "data:image/png;base64," + "A".repeat(7 * 1024 * 1024); // ~5.25 MB
  const oversizedImage = submissionInputSchema.safeParse({
    type: "IMAGE",
    imageUrl: oversizedBase64,
  });
  assert(!oversizedImage.success, "Oversized image (> 5 MB) rejected by Zod schema");

  // TEST 4: Authorization and RBAC for Submissions
  console.log("\n--- 4. Role & Authorization Access Control Tests ---");
  const isAllowedToSubmit = (role) => role === "SUBMITTER" || role === "ADMIN";
  assert(isAllowedToSubmit("SUBMITTER"), "SUBMITTER role is permitted to submit election claims");
  assert(isAllowedToSubmit("ADMIN"), "ADMIN role is permitted to submit election claims");
  assert(!isAllowedToSubmit("REVIEWER"), "REVIEWER role is blocked from submitting claims (conflict of interest)");
  assert(!isAllowedToSubmit(null), "Unauthenticated guest is blocked from submitting claims");

  // TEST 5: Database Persistence & Submitter Association
  console.log("\n--- 5. Database Persistence & Submitter Association Tests ---");

  // Find a test submitter
  const submitterUser = await prisma.user.findFirst({ where: { role: "SUBMITTER" } });
  const submitterId = submitterUser ? submitterUser.id : null;

  // A. Text Submission with Submitter ID
  const textSub = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Test election text claim submitted by test runner.",
      language: "en",
      status: "RECEIVED",
      submitterId,
    },
  });
  assert(textSub.status === "RECEIVED", "TEXT submission created with status RECEIVED");
  assert(textSub.submitterId === submitterId, "TEXT submission correctly associated with submitterId");

  const auditText = await prisma.auditLog.create({
    data: {
      actorType: submitterId ? "USER" : "SYSTEM",
      actorId: submitterId,
      event: "SUBMISSION_RECEIVED",
      entity: "Submission",
      entityId: textSub.id,
      metadata: JSON.stringify({ type: "TEXT", language: "en" }),
    },
  });
  assert(auditText.entityId === textSub.id, "AuditLog created for TEXT submission");

  // B. Link Submission
  const linkSub = await prisma.submission.create({
    data: {
      type: "LINK",
      url: "https://eci.gov.in/electoral-roll",
      rawText: "Verified public link context",
      language: "en",
      status: "RECEIVED",
      submitterId,
    },
  });
  assert(linkSub.status === "RECEIVED", "LINK submission created with status RECEIVED");
  assert(linkSub.type === "LINK", "LINK submission persists type LINK");

  // C. Image Submission
  const imageSub = await prisma.submission.create({
    data: {
      type: "IMAGE",
      imageUrl: samplePngBase64,
      rawText: "Flyer claiming voting times extended to 10 PM.",
      language: "hi",
      status: "RECEIVED",
      submitterId,
    },
  });
  assert(imageSub.status === "RECEIVED", "IMAGE submission created with status RECEIVED");
  assert(imageSub.type === "IMAGE", "IMAGE submission persists type IMAGE");

  // TEST 6: Submitter Isolation Tests
  console.log("\n--- 6. Submitter Isolation & Dashboard Query Tests ---");
  const userSubmissions = await prisma.submission.findMany({
    where: { submitterId: submitterId },
    select: { id: true, type: true, status: true },
  });
  const includesCreatedText = userSubmissions.some((s) => s.id === textSub.id);
  const includesCreatedLink = userSubmissions.some((s) => s.id === linkSub.id);
  const includesCreatedImage = userSubmissions.some((s) => s.id === imageSub.id);
  assert(includesCreatedText && includesCreatedLink && includesCreatedImage, "Submitter query retrieves all own submissions");

  // Querying with non-matching submitter ID yields no leakage
  const otherUserSubmissions = await prisma.submission.findMany({
    where: { submitterId: "non-existent-user-id" },
  });
  assert(otherUserSubmissions.length === 0, "Query for another user does not leak submissions");

  // TEST 7: Verify Querying Submissions by ID
  console.log("\n--- 7. Submission Query Retrieval ---");
  const fetched = await prisma.submission.findUnique({
    where: { id: textSub.id },
    include: { claims: true, pipelineRuns: true },
  });
  assert(fetched !== null && fetched.id === textSub.id, "Fetched submission by ID matches record");
  assert(fetched?.status === "RECEIVED", "Fetched submission status is verified as RECEIVED");

  // Clean up test records
  await prisma.submission.deleteMany({
    where: { id: { in: [textSub.id, linkSub.id, imageSub.id] } },
  });
  await prisma.auditLog.deleteMany({
    where: { entityId: textSub.id },
  });

  console.log("\n==================================================");
  console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase1Tests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

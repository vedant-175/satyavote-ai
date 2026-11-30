const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

/**
 * Non-destructive, idempotent development/test seed script.
 * Strictly refuses execution in production environments and never deletes existing records
 * or prints credentials to logs.
 */
async function main() {
  const isProd =
    process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  const allowSeed =
    process.env.ALLOW_DEV_SEED === "true" || process.argv.includes("--allow-seed");

  if (isProd) {
    console.error("REFUSED: prisma/seed.js cannot run in production environments.");
    process.exit(1);
  }

  if (!allowSeed) {
    console.error(
      "REFUSED: Development seed requires ALLOW_DEV_SEED=true or --allow-seed to prevent accidental database writes."
    );
    process.exit(1);
  }

  console.log("Starting safe idempotent development seeding (non-destructive)...");

  // 1. Safe user creation: never overwrite existing real users or print passwords
  const demoPasswordSeed = process.env.SEED_DEFAULT_PASSWORD || "DevDemoPass@123!";
  const salt = await bcrypt.genSalt(10);

  async function ensureDemoUser({ email, name, role }) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return existing;
    }
    const passwordHash = await bcrypt.hash(demoPasswordSeed, salt);
    return prisma.user.create({
      data: { name, email, passwordHash, role },
    });
  }

  const submitter = await ensureDemoUser({
    email: "submitter@electionverify.org",
    name: "Aarav Sharma (Citizen)",
    role: "SUBMITTER",
  });
  const reviewer = await ensureDemoUser({
    email: "reviewer@electionverify.org",
    name: "Priya Nair (ECI Reviewer)",
    role: "REVIEWER",
  });
  await ensureDemoUser({
    email: "admin@electionverify.org",
    name: "Devendra Verma (Chief Admin)",
    role: "ADMIN",
  });

  console.log("Verified demo user records (passwords intentionally redacted from logs).");

  // 2. Idempotent source profile seeding
  const sourceProfiles = [
    {
      domain: "eci.gov.in",
      ageDays: null,
      reputationTier: "OFFICIAL",
      notes: "Official Portal of Election Commission of India (ECI).",
    },
    {
      domain: "pib.gov.in",
      ageDays: null,
      reputationTier: "OFFICIAL",
      notes: "Press Information Bureau (PIB) Fact Check Unit.",
    },
    {
      domain: "ceodelhi.gov.in",
      ageDays: null,
      reputationTier: "OFFICIAL",
      notes: "Chief Electoral Officer Delhi official portal.",
    },
    {
      domain: "ceopunjab.gov.in",
      ageDays: null,
      reputationTier: "OFFICIAL",
      notes: "Chief Electoral Officer Punjab official portal.",
    },
    {
      domain: "altnews.in",
      ageDays: null,
      reputationTier: "CERTIFIED_FACT_CHECKER",
      notes: "IFCN-signatory independent Indian fact-checking organization.",
    },
    {
      domain: "boomlive.in",
      ageDays: null,
      reputationTier: "CERTIFIED_FACT_CHECKER",
      notes: "IFCN-certified multilingual fact-checker.",
    },
    {
      domain: "thequint.com",
      ageDays: null,
      reputationTier: "MAINSTREAM_NEWS",
      notes: "WebQoof fact-check division, IFCN signatory.",
    },
  ];

  for (const src of sourceProfiles) {
    await prisma.sourceProfile.upsert({
      where: { domain: src.domain },
      update: { reputationTier: src.reputationTier, notes: src.notes },
      create: src,
    });
  }

  // 3. Seed isolated demo claims tagged strictly with isDemo: true (never duplicates)
  const demoEntries = [
    {
      subId: "demo-sub-epic-rule",
      claimId: "demo-claim-epic-rule",
      rawText: "Citizens without physical EPIC card are barred from voting even if on voter roll.",
      claimText: "Citizens without a physical voter ID card cannot vote under any circumstances.",
      language: "en",
      topic: "Voter Identification & Rolls",
      state: "National",
      aiVerdict: "CONTRADICTED",
      aiConfidence: 0.92,
      finalVerdict: "CONTRADICTED",
      finalNote: "Demo record: ECI permits 12 approved photo identity alternatives if registered on roll.",
      evUrl: "https://eci.gov.in/voter-education/faq/",
      evTitle: "Voting without EPIC Statutory FAQ",
      evSnippet: "Electors on the roll can present 12 approved alternative photo IDs.",
    },
  ];

  for (const item of demoEntries) {
    await prisma.submission.upsert({
      where: { id: item.subId },
      update: {},
      create: {
        id: item.subId,
        type: "TEXT",
        rawText: item.rawText,
        language: item.language,
        status: "PUBLISHED",
        isDemo: true,
        submitterId: submitter.id,
      },
    });

    await prisma.claim.upsert({
      where: { id: item.claimId },
      update: {},
      create: {
        id: item.claimId,
        submissionId: item.subId,
        text: item.claimText,
        language: item.language,
        checkable: true,
        topic: item.topic,
        state: item.state,
        isDemo: true,
        aiVerdict: item.aiVerdict,
        aiConfidence: item.aiConfidence,
        aiReasoning: "Demo fixture claim excluded from live analytics.",
        finalVerdict: item.finalVerdict,
        finalNote: item.finalNote,
        reviewedById: reviewer.id,
        publishedAt: new Date(),
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      actorId: null,
      event: "DEV_SEED_APPLIED",
      entity: "SYSTEM",
      entityId: "DEV_SEED",
      metadata: {
        nonDestructive: true,
        timestamp: new Date().toISOString(),
      },
    },
  });

  console.log("Idempotent development seed completed without deleting existing records.");
}

main()
  .catch((e) => {
    console.error("Error seeding database:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

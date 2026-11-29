import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Starting database seeding (SQLite)...");

  // 1. Clean existing records for idempotent runs
  await prisma.reviewAction.deleteMany();
  await prisma.evidence.deleteMany();
  await prisma.pipelineRun.deleteMany();
  await prisma.claim.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.sourceProfile.deleteMany();
  await prisma.user.deleteMany();

  // 2. Hash passwords for demo users
  const salt = await bcrypt.genSalt(10);
  const submitterPassword = await bcrypt.hash("Submitter@123", salt);
  const reviewerPassword = await bcrypt.hash("Reviewer@123", salt);
  const adminPassword = await bcrypt.hash("Admin@123", salt);

  // 3. Seed Demo Users (One per role) - Module 1: Vaishnavi
  const submitter = await prisma.user.create({
    data: {
      name: "Aarav Sharma (Citizen)",
      email: "submitter@electionverify.org",
      passwordHash: submitterPassword,
      role: "SUBMITTER",
    },
  });

  const reviewer = await prisma.user.create({
    data: {
      name: "Priya Nair (ECI Reviewer)",
      email: "reviewer@electionverify.org",
      passwordHash: reviewerPassword,
      role: "REVIEWER",
    },
  });

  const admin = await prisma.user.create({
    data: {
      name: "Devendra Verma (Chief Admin)",
      email: "admin@electionverify.org",
      passwordHash: adminPassword,
      role: "ADMIN",
    },
  });

  console.log(`✅ Seeded 3 Demo Users:
  - SUBMITTER: ${submitter.email} (Password: Submitter@123)
  - REVIEWER:  ${reviewer.email}  (Password: Reviewer@123)
  - ADMIN:     ${admin.email}     (Password: Admin@123)`);

  // 4. Seed Known Official & Credible Source Profiles (Indian Election Context)
  const sourceProfiles = [
    {
      domain: "eci.gov.in",
      ageDays: 9500,
      reputationTier: "OFFICIAL",
      notes: "Official Portal of Election Commission of India (ECI). High authority source.",
    },
    {
      domain: "pib.gov.in",
      ageDays: 8500,
      reputationTier: "OFFICIAL",
      notes: "Press Information Bureau (PIB) Fact Check Unit. High authority government debunker.",
    },
    {
      domain: "ceodelhi.gov.in",
      ageDays: 7000,
      reputationTier: "OFFICIAL",
      notes: "Chief Electoral Officer Delhi official portal.",
    },
    {
      domain: "ceopunjab.gov.in",
      ageDays: 6800,
      reputationTier: "OFFICIAL",
      notes: "Chief Electoral Officer Punjab official portal.",
    },
    {
      domain: "altnews.in",
      ageDays: 2800,
      reputationTier: "CERTIFIED_FACT_CHECKER",
      notes: "IFCN certified independent Indian fact-checking organization.",
    },
    {
      domain: "boomlive.in",
      ageDays: 3400,
      reputationTier: "CERTIFIED_FACT_CHECKER",
      notes: "IFCN certified fact-checker specialized in multilingual debunks (English, Hindi, Bengali).",
    },
    {
      domain: "thequint.com",
      ageDays: 3600,
      reputationTier: "MAINSTREAM_NEWS",
      notes: "WebQoof fact-check division, certified by IFCN.",
    },
  ];

  for (const src of sourceProfiles) {
    await prisma.sourceProfile.create({ data: src });
  }
  console.log(`✅ Seeded ${sourceProfiles.length} authoritative source profiles.`);

  // 5. Seed Published Certified Claims for Public Library Demo - Module 2 & 4
  const sub1 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Citizens without physical EPIC card are strictly banned from voting even if registered on electoral roll.",
      language: "en",
      status: "PUBLISHED",
      submitterId: submitter.id,
    },
  });

  const claim1 = await prisma.claim.create({
    data: {
      submissionId: sub1.id,
      text: "Citizens without a physical voter ID card cannot vote under any circumstances.",
      language: "en",
      checkable: true,
      topic: "Voter Identification & Rolls",
      state: "National",
      repeatCount: 14,
      aiVerdict: "CONTRADICTED",
      aiConfidence: 0.98,
      aiReasoning: "Debunked by Election Commission of India guidelines and PIB Fact Check.",
      finalVerdict: "CONTRADICTED",
      finalNote: "Debunked: ECI statutory instructions explicitly permit 12 alternative government-issued photo identity documents (Aadhaar, Passport, Driving License, PAN card, etc.) if elector name appears on voter list.",
      reviewedById: reviewer.id,
      publishedAt: new Date(Date.now() - 3600000 * 24),
    },
  });

  await prisma.evidence.createMany({
    data: [
      {
        claimId: claim1.id,
        kind: "OFFICIAL",
        sourceName: "Election Commission of India (ECI)",
        url: "https://eci.gov.in/electoral-roll/valid-documents-for-voting",
        title: "ECI Order on Alternative Identity Documents for Voting",
        snippet: "Electors whose names appear in the electoral roll can produce any of the 12 specified photo identity documents if EPIC is not available.",
        stance: "CONTRADICTS",
      },
      {
        claimId: claim1.id,
        kind: "FACT_CHECK",
        sourceName: "PIB Fact Check Unit",
        url: "https://pib.gov.in/factcheck/voter-id-myth-debunk",
        title: "PIB Fact Check: Physical Voter ID Card Not Mandatory If Enrolled",
        snippet: "Claim stating voters without physical EPIC card will be turned away is FALSE. Aadhaar, Passport and 10 other IDs are valid.",
        stance: "CONTRADICTS",
      },
    ],
  });

  // Second Published Claim: EVM Hacking Claim
  const sub2 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Wireless Wi-Fi microchip discovered inside M3 voting machines enables remote vote manipulation.",
      language: "en",
      status: "PUBLISHED",
      submitterId: submitter.id,
    },
  });

  const claim2 = await prisma.claim.create({
    data: {
      submissionId: sub2.id,
      text: "Indian EVMs have wireless Wi-Fi and Bluetooth capabilities allowing remote alteration of vote counts.",
      language: "en",
      checkable: true,
      topic: "EVM & Voting Technology",
      state: "National",
      repeatCount: 22,
      aiVerdict: "CONTRADICTED",
      aiConfidence: 0.99,
      aiReasoning: "Technical Expert Committee documentation and Supreme Court judgements confirm EVMs are stand-alone non-networked devices.",
      finalVerdict: "CONTRADICTED",
      finalNote: "Debunked: Indian M3 EVMs are standalone machines without wireless, Bluetooth, or internet hardware components. Confirmed by Supreme Court of India.",
      reviewedById: reviewer.id,
      publishedAt: new Date(Date.now() - 3600000 * 18),
    },
  });

  await prisma.evidence.createMany({
    data: [
      {
        claimId: claim2.id,
        kind: "OFFICIAL",
        sourceName: "ECI Technical Expert Committee Report",
        url: "https://eci.gov.in/evm-security-features",
        title: "Status Paper on Electronic Voting Machine (EVM) Edition 4",
        snippet: "Indian EVMs are standalone, battery-operated computers with no communication capability via Internet, Wi-Fi, or Bluetooth.",
        stance: "CONTRADICTS",
      },
      {
        claimId: claim2.id,
        kind: "FACT_CHECK",
        sourceName: "BOOM FactCheck",
        url: "https://boomlive.in/fact-check/evm-bluetooth-hack-hoax",
        title: "Viral Bluetooth EVM Hack Video Fact Checked",
        snippet: "Technical inspection reveals the smartphone video was detecting nearby consumer wireless headphones, not the voting unit.",
        stance: "CONTRADICTS",
      },
    ],
  });

  // Third Published Claim: Valid Official Rule (SUPPORTED)
  const sub3 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Polling booth queues inside station before 6 PM are legally guaranteed right to cast ballot.",
      language: "en",
      status: "PUBLISHED",
      submitterId: submitter.id,
    },
  });

  const claim3 = await prisma.claim.create({
    data: {
      submissionId: sub3.id,
      text: "Every registered voter standing inside the polling station queue at official closing time must be allowed to vote.",
      language: "en",
      checkable: true,
      topic: "Polling Station Guidelines",
      state: "National",
      repeatCount: 8,
      aiVerdict: "SUPPORTED",
      aiConfidence: 0.96,
      aiReasoning: "Explicitly backed by statutory Rule 43 of the Conduct of Elections Rules 1961.",
      finalVerdict: "SUPPORTED",
      finalNote: "Verified: Presiding Officer issues numbered slips to all electors present in the queue at closing hour, ensuring every queued elector can cast their vote.",
      reviewedById: reviewer.id,
      publishedAt: new Date(Date.now() - 3600000 * 6),
    },
  });

  await prisma.evidence.create({
    data: {
      claimId: claim3.id,
      kind: "OFFICIAL",
      sourceName: "Handbook for Presiding Officers 2024 (ECI)",
      url: "https://eci.gov.in/files/file/handbook-presiding-officers",
      title: "Closing of Poll Guidelines (Chapter XVI)",
      snippet: "All electors present at the polling station at the hour fixed for the close of the poll are entitled to cast their votes. Numbered slips shall be distributed.",
      stance: "SUPPORTS",
    },
  });

  // Fourth Published Claim: Hindi Multilingual Misleading Claim
  const sub4 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "निजी वाहनों का उपयोग मतदान समाप्ति के बाद ईवीएम ले जाने के लिए किया गया।",
      language: "hi",
      status: "PUBLISHED",
      submitterId: submitter.id,
    },
  });

  const claim4 = await prisma.claim.create({
    data: {
      submissionId: sub4.id,
      text: "Private vehicles were used to transport voting machines after voting concluded.",
      originalText: "निजी वाहनों का उपयोग मतदान समाप्ति के बाद ईवीएम ले जाने के लिए किया गया।",
      language: "hi",
      checkable: true,
      topic: "EVM & Voting Technology",
      state: "National",
      repeatCount: 5,
      aiVerdict: "MISLEADING",
      aiConfidence: 0.88,
      aiReasoning: "Forensic image and video analysis detected recycled historical footage from 2019 attributed deceptively to current election.",
      finalVerdict: "MISLEADING",
      finalNote: "Misleading: Video dates back to 2019 Assam election following an official vehicle breakdown. It has been recirculated out of context.",
      reviewedById: reviewer.id,
      publishedAt: new Date(Date.now() - 3600000 * 2),
    },
  });

  await prisma.evidence.create({
    data: {
      claimId: claim4.id,
      kind: "FACT_CHECK",
      sourceName: "BOOM FactCheck Hindi",
      url: "https://boomlive.in/hindi/evm-recycled-video-debunk",
      title: "पुराना 2019 वीडियो हालिया चुनाव का बताकर भ्रामक दावे के साथ वायरल",
      snippet: "जांच में पाया गया कि यह वीडियो 2019 का है और इसका वर्तमान चुनाव से कोई संबंध नहीं है।",
      stance: "CONTRADICTS",
    },
  });

  // Fifth Published Claim: Punjabi Multilingual Home Voting
  const sub5 = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "85 ਸਾਲ ਅਤੇ ਇਸ ਤੋਂ ਵੱਧ ਉਮਰ ਦੇ ਬਜ਼ੁਰਗ ਨਾਗਰਿਕ ਘਰ ਬੈਠੇ ਵੋਟ ਪਾ ਸਕਦੇ ਹਨ।",
      language: "pa",
      status: "PUBLISHED",
      submitterId: submitter.id,
    },
  });

  const claim5 = await prisma.claim.create({
    data: {
      submissionId: sub5.id,
      text: "Elderly citizens aged 85 and above can vote from home using postal ballot facility.",
      originalText: "85 ਸਾਲ ਅਤੇ ਇਸ ਤੋਂ ਵੱਧ ਉਮਰ ਦੇ ਬਜ਼ੁਰਗ ਨਾਗਰਿਕ ਘਰ ਬੈਠੇ ਵੋਟ ਪਾ ਸਕਦੇ ਹਨ।",
      language: "pa",
      checkable: true,
      topic: "Voter Identification & Rolls",
      state: "Punjab",
      repeatCount: 4,
      aiVerdict: "SUPPORTED",
      aiConfidence: 0.95,
      aiReasoning: "Chief Electoral Officer Punjab circular formally confirms home voting facility for 85+ voters.",
      finalVerdict: "SUPPORTED",
      finalNote: "Verified: Election Commission guidelines under Rule 27A permit electors aged 85+ to exercise franchise via home postal ballot.",
      reviewedById: reviewer.id,
      publishedAt: new Date(Date.now() - 3600000 * 1),
    },
  });

  await prisma.evidence.create({
    data: {
      claimId: claim5.id,
      kind: "OFFICIAL",
      sourceName: "Chief Electoral Officer Punjab",
      url: "https://ceopunjab.gov.in/home-voting-elderly",
      title: "ਵੋਟਿੰਗ ਪ੍ਰਕਿਰਿਆ: 85 ਸਾਲ ਤੋਂ ਵੱਧ ਉਮਰ ਦੇ ਬਜ਼ੁਰਗਾਂ ਲਈ ਘਰ ਬੈਠੇ ਵੋਟਿੰਗ ਦੀ ਸਹੂਲਤ",
      snippet: "ਚੋਣ ਕਮਿਸ਼ਨ ਵੱਲੋਂ ਫਾਰਮ 12ਡੀ ਰਾਹੀਂ ਘਰ ਬੈਠੇ ਵੋਟ ਪਾਉਣ ਦੀ ਨਵੀਂ ਸਹੂਲਤ ਜਾਰੀ ਕੀਤੀ ਗਈ ਹੈ।",
      stance: "SUPPORTS",
    },
  });

  // 6. Seed a pending claim in reviewer queue for testing human review
  const pendingSub = await prisma.submission.create({
    data: {
      type: "TEXT",
      rawText: "Voter slips issued by political parties are accepted as proof of identity at polling booths.",
      language: "en",
      status: "IN_REVIEW",
      submitterId: submitter.id,
    },
  });

  await prisma.claim.create({
    data: {
      submissionId: pendingSub.id,
      text: "Political party unofficial identity slips can be used as proof of voter identity inside the booth.",
      language: "en",
      checkable: true,
      topic: "Voter Identification & Rolls",
      state: "National",
      repeatCount: 1,
      aiVerdict: "CONTRADICTED",
      aiConfidence: 0.92,
      aiReasoning: "Party slips only contain roll serial number and do not qualify as photographic identity proof.",
      finalVerdict: null, // Pending reviewer adjudication
      reviewedById: null,
      publishedAt: null,
    },
  });

  // 7. Log Initial Seed in AuditLog
  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      actorId: admin.id,
      event: "DATABASE_SEEDED",
      entity: "SYSTEM",
      entityId: "INIT",
      metadata: JSON.stringify({
        demoUsers: 3,
        sources: sourceProfiles.length,
        publishedClaims: 5,
        version: "1.0.0",
      }),
    },
  });

  console.log("🎉 Seeding completed successfully with SQLite!");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

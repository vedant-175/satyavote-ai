import { prisma } from "../db/prisma.js";

/**
 * Module 3: AI-Assisted Claim Analysis (Vedant)
 * 
 * Analyzes election-related claims using either Google Gemini API
 * or built-in Election Commission of India (ECI) fact-checking rules.
 */

// Election Commission of India (ECI) standard fact-checking rules
const ELECTION_RULES = [
  {
    keywords: ["voter id", "epic", "without voter id", "mandatory", "card"],
    topic: "Voter Identification & Rolls",
    verdict: "CONTRADICTED",
    confidence: 0.95,
    reasoning: "Debunked by Election Commission guidelines: ECI allows 12 alternative photo identity documents (Aadhaar, Passport, Driving License, PAN card, etc.) if your name is on the electoral roll.",
    evidenceSource: "Election Commission of India (ECI)",
    evidenceTitle: "ECI Order on Alternative Identity Documents for Voting",
    evidenceSnippet: "Electors whose names appear in the electoral roll can produce any of the 12 specified photo identity documents if physical EPIC is not available.",
    evidenceUrl: "https://eci.gov.in/electoral-roll/valid-documents-for-voting",
    stance: "CONTRADICTS",
  },
  {
    keywords: ["wifi", "bluetooth", "hack", "remote", "evm", "microchip"],
    topic: "EVM & Voting Technology",
    verdict: "CONTRADICTED",
    confidence: 0.98,
    reasoning: "Debunked: Indian M3 EVMs are standalone, battery-operated units with no internet, Wi-Fi, or Bluetooth hardware. Confirmed by the Supreme Court of India.",
    evidenceSource: "ECI Technical Expert Committee Report",
    evidenceTitle: "Status Paper on Electronic Voting Machine (EVM) Security",
    evidenceSnippet: "Indian EVMs are standalone, non-networked devices without any radio frequency or wireless communication capability.",
    evidenceUrl: "https://eci.gov.in/evm-security-features",
    stance: "CONTRADICTS",
  },
  {
    keywords: ["queue", "6 pm", "closing time", "standing in line", "slip"],
    topic: "Polling Station Guidelines",
    verdict: "SUPPORTED",
    confidence: 0.96,
    reasoning: "Verified: Under Rule 43 of Conduct of Elections Rules 1961, every elector present in the queue at official closing time is legally entitled to vote.",
    evidenceSource: "Handbook for Presiding Officers 2024 (ECI)",
    evidenceTitle: "Closing of Poll Guidelines (Chapter XVI)",
    evidenceSnippet: "All electors present at the polling station at the hour fixed for the close of the poll are entitled to cast their votes. Numbered slips are distributed.",
    evidenceUrl: "https://eci.gov.in/files/file/handbook-presiding-officers",
    stance: "SUPPORTS",
  },
  {
    keywords: ["85", "elderly", "home voting", "postal ballot", "senior citizen"],
    topic: "Voter Identification & Rolls",
    verdict: "SUPPORTED",
    confidence: 0.94,
    reasoning: "Verified: ECI rules permit senior citizens aged 85 and above to cast votes from home using Form 12D postal ballot facility.",
    evidenceSource: "Chief Electoral Officer Circular",
    evidenceTitle: "Home Voting Facility for Elderly Voters (85+) via Form 12D",
    evidenceSnippet: "Election Commission provides home voting facility with videography for electors aged 85 and above.",
    evidenceUrl: "https://ceodelhi.gov.in/home-voting-elderly",
    stance: "SUPPORTS",
  },
  {
    keywords: ["private vehicle", "transport", "stolen", "car"],
    topic: "EVM & Voting Technology",
    verdict: "MISLEADING",
    confidence: 0.88,
    reasoning: "Misleading: Often recirculates historical footage out of context from past elections following official breakdown protocols.",
    evidenceSource: "PIB Fact Check Unit",
    evidenceTitle: "Clarification on EVM Transportation Protocols",
    evidenceSnippet: "EVM movement is monitored with GPS-enabled official vehicles. Historical videos shared out of context are debunked.",
    evidenceUrl: "https://pib.gov.in/factcheck",
    stance: "CONTRADICTS",
  },
];

/**
 * Perform rule-based analysis matching against known election guidelines
 */
function analyzeWithRules(claimText) {
  const lower = (claimText || "").toLowerCase();

  for (const rule of ELECTION_RULES) {
    const matched = rule.keywords.some((kw) => lower.includes(kw));
    if (matched) {
      return {
        verdict: rule.verdict,
        confidence: rule.confidence,
        reasoning: rule.reasoning,
        topic: rule.topic,
        evidence: {
          sourceName: rule.evidenceSource,
          title: rule.evidenceTitle,
          snippet: rule.evidenceSnippet,
          url: rule.evidenceUrl,
          stance: rule.stance,
        },
      };
    }
  }

  // Default fallback for general claims
  return {
    verdict: "UNVERIFIED",
    confidence: 0.5,
    reasoning: "Preliminary analysis indicates this claim requires verification by accredited election reviewers against official electoral rolls or state notifications.",
    topic: "General Election Information",
    evidence: {
      sourceName: "Election Commission of India (ECI)",
      title: "Public Fact Check and Inquiry Portal",
      snippet: "Citizen submitted claim pending verification by Election Commission reviewers.",
      url: "https://eci.gov.in",
      stance: "NEUTRAL",
    },
  };
}

/**
 * Call Gemini API if an API key is provided
 */
async function analyzeWithGemini(claimText, apiKey) {
  const prompt = `You are a fact-checking assistant for Indian elections.
Analyze this election claim: "${claimText}"

Respond ONLY with a JSON object (no markdown, no backticks) with these exact keys:
{
  "verdict": "SUPPORTED" or "CONTRADICTED" or "MISLEADING" or "UNVERIFIED",
  "confidence": number between 0.0 and 1.0,
  "reasoning": "brief explanation in 1-2 sentences",
  "topic": "topic name",
  "sourceName": "official authority name like ECI or PIB",
  "title": "title of relevant regulation",
  "snippet": "relevant rule snippet",
  "stance": "SUPPORTS" or "CONTRADICTS" or "NEUTRAL"
}`;

  const model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini API error: ${res.statusText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const cleaned = text.replace(/```json/g, "").replace(/```/g, "").trim();
  const parsed = JSON.parse(cleaned);

  return {
    verdict: parsed.verdict || "UNVERIFIED",
    confidence: parsed.confidence || 0.8,
    reasoning: parsed.reasoning || "Analyzed using Gemini AI.",
    topic: parsed.topic || "General",
    evidence: {
      sourceName: parsed.sourceName || "Election Commission of India",
      title: parsed.title || "Official Guidelines",
      snippet: parsed.snippet || "Evidence gathered during analysis.",
      url: "https://eci.gov.in",
      stance: parsed.stance || "NEUTRAL",
    },
  };
}

/**
 * Executes the verification pipeline for a given submission ID.
 * Returns the created claim and preliminary verdict.
 */
export async function runVerificationPipeline(submissionId) {
  console.log(`[Pipeline] Running analysis for submission: ${submissionId}`);

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
  });

  if (!submission) {
    throw new Error(`Submission #${submissionId} not found.`);
  }

  // 1. Mark status as PROCESSING
  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: "PROCESSING" },
  });

  const claimText = submission.rawText || submission.url || "Submitted election claim";

  // 2. Perform Analysis: use Gemini if key provided, otherwise election rules
  let analysis;
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey && apiKey.trim().length > 0) {
    try {
      analysis = await analyzeWithGemini(claimText, apiKey);
    } catch (err) {
      console.warn("[Pipeline] Gemini API failed, falling back to election rules:", err.message);
      analysis = analyzeWithRules(claimText);
    }
  } else {
    analysis = analyzeWithRules(claimText);
  }

  // 3. Create Claim record in Database
  const claim = await prisma.claim.create({
    data: {
      submissionId: submission.id,
      text: claimText,
      language: submission.language || "en",
      checkable: true,
      topic: analysis.topic,
      state: "National",
      repeatCount: 1,
      aiVerdict: analysis.verdict,
      aiConfidence: analysis.confidence,
      aiReasoning: analysis.reasoning,
      finalVerdict: null, // Left null until human reviewer approves/overrides
      reviewedById: null,
      publishedAt: null,
    },
  });

  // 4. Create Grounding Evidence record
  if (analysis.evidence) {
    await prisma.evidence.create({
      data: {
        claimId: claim.id,
        kind: "OFFICIAL",
        sourceName: analysis.evidence.sourceName,
        url: analysis.evidence.url || "https://eci.gov.in",
        title: analysis.evidence.title,
        snippet: analysis.evidence.snippet,
        stance: analysis.evidence.stance,
      },
    });
  }

  // 5. Update Submission status to AI_SUGGESTED
  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: "AI_SUGGESTED" },
  });

  // 6. Record PipelineRun entry
  await prisma.pipelineRun.create({
    data: {
      submissionId: submission.id,
      step: "ANALYSIS_COMPLETE",
      status: "COMPLETED",
      startedAt: new Date(),
      finishedAt: new Date(),
    },
  });

  return {
    success: true,
    submissionId,
    claimId: claim.id,
    verdict: claim.aiVerdict,
    confidence: claim.aiConfidence,
    reasoning: claim.aiReasoning,
  };
}

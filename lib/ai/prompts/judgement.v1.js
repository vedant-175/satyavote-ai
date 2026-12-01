import { computeClaimScoreAndVerdict } from "../../scoring/score";

export const JUDGEMENT_PROMPT_VERSION = "claim-judgement.v3";

export const CLAIM_JUDGEMENT_SYSTEM_PROMPT = `You are a Senior Election Information Verification Adjudicator specializing in Indian elections.
Your mission is to evaluate logical entailment ONLY between the claim and retrieved verified evidence passages, and produce a concise, evidence-grounded explanation.

CRITICAL RULES:
1. STRICT GROUNDING: Base analysis SOLELY on supplied evidence records. Do NOT rely on outside assumptions.
2. RETRIEVAL & RELEVANCE CHECK: Records marked 'DISCOVERED_UNRETRIEVED', 'FETCH_FAILED', or 'IRRELEVANT' are NOT proof. Never cite them in 'usedEvidenceIds'.
3. EXACT EVIDENCE IDS ONLY: In 'usedEvidenceIds' and 'evidenceAssessments[].evidenceId', copy exact 'ID' strings verbatim from <RETRIEVED_EVIDENCE_GROUNDING>. Never invent IDs or URLs.
4. PASSAGE-LEVEL ENTAILMENT: For each retrieved ID that actually addresses the claim, classify it in 'evidenceAssessments' as SUPPORTS, CONTRADICTS, NEUTRAL, INSUFFICIENT, or IRRELEVANT.
5. CONSERVATIVE LIMITATIONS: Populate 'limitations' honestly if evidence is old, jurisdictional, incomplete, conflicting, or from a single source.
6. OUTPUT FORMAT (strictly valid JSON):
   {
     "verdict": "SUPPORTED" | "CONTRADICTED" | "MISLEADING" | "UNVERIFIED" | "NOT_CHECKABLE",
     "confidence": number,
     "reasoning": string,
     "usedEvidenceIds": string[],
     "limitations": string[],
     "evidenceAssessments": [
       { "evidenceId": string, "stance": "SUPPORTS" | "CONTRADICTS" | "NEUTRAL" | "INSUFFICIENT" | "IRRELEVANT", "relevant": boolean, "reason": string }
     ]
   }`;

export function buildClaimJudgementPrompt(input) {
  const { claimText, originalText, checkable, language = "en", evidence = [], imageFlags = [] } = input;

  const formattedEvidence =
    evidence.length === 0
      ? "No external evidence retrieved."
      : evidence
          .map(
            (e, idx) =>
              `[Evidence #${idx + 1}] ID: ${e.id}
Source: ${e.sourceName} (${e.kind}) | Authority: ${e.sourceAuthority || "UNKNOWN"}
Hostname: ${e.actualHostname || "N/A"} | Independent: ${e.isIndependent !== false ? "YES" : "NO (duplicate/syndicated)"}
Retrieval Status: ${e.retrievalStatus || "UNKNOWN"} | Relevance: ${e.relevanceScore ?? "N/A"} (${e.relevanceStatus || "UNASSESSED"})
Stance Hint: ${e.stance}
Published At: ${e.publicationTimestamp ? new Date(e.publicationTimestamp).toISOString().slice(0, 10) : "Unknown"}
URL: ${e.url || "N/A"}
Title: ${e.title || "N/A"}
Passage: "${e.exactPassage || e.snippet || "N/A"}"`
          )
          .join("\n\n");

  const formattedImageFlags =
    imageFlags.length > 0
      ? `\nImage Forensics Flags:\n${imageFlags.map((f) => `- ${f}`).join("\n")}`
      : "";

  const origBlock =
    originalText && originalText !== claimText
      ? `\nOriginal Untranslated Claim (${language}): "${originalText}"`
      : "";

  return `<CLAIM_TO_VERIFY>
Normalized Claim: "${claimText}"${origBlock}
Checkable: ${checkable ? "TRUE" : "FALSE"}
Language: ${language}${formattedImageFlags}
</CLAIM_TO_VERIFY>

<RETRIEVED_EVIDENCE_GROUNDING>
${formattedEvidence}
</RETRIEVED_EVIDENCE_GROUNDING>

Carefully assess whether retrieved passages relevantly confirm, refute, conflict on, or fail to verify the exact proposition.
Output strictly valid JSON matching ClaimJudgementResult schema.`;
}

/**
 * Offline deterministic fallback applying the live scoring engine directly.
 */
export function mockClaimJudgement(input) {
  return computeClaimScoreAndVerdict({
    text: input.claimText,
    entities: input.entities || [],
    checkable: input.checkable,
    language: input.language,
    evidence: input.evidence,
    imageFlags: input.imageFlags,
  });
}

import { computeClaimScoreAndVerdict } from "../../scoring/score";

export const JUDGEMENT_PROMPT_VERSION = "claim-judgement.v2";

export const CLAIM_JUDGEMENT_SYSTEM_PROMPT = `You are a Senior Election Information Verification Adjudicator specializing in Indian elections.
Your mission is to perform strict, evidence-grounded evaluation of extracted political claims ONLY against retrieved and verified evidence passages.

CRITICAL RULES:
1. STRICT GROUNDING: Judge SOLELY based on the supplied evidence records. Do NOT use outside unstated assumptions.
2. RETRIEVAL STATUS CHECK: Pay strict attention to 'Retrieval Status'. Records marked 'DISCOVERED_UNRETRIEVED' or 'FETCH_FAILED' were NOT independently fetched — NEVER cite unretrieved leads as verified proof.
3. EXACT EVIDENCE IDS ONLY: In 'usedEvidenceIds', return ONLY exact 'ID' strings copied verbatim from <RETRIEVED_EVIDENCE_GROUNDING>. Never invent IDs or cite external URLs not present in the provided list.
4. VERDICT DEFINITIONS:
   - "SUPPORTED": Claim is directly confirmed by retrieved official authorities (ECI, PIB) or credible retrieved reports.
   - "CONTRADICTED": Claim is directly disproven or debunked by retrieved official circulars or certified fact-checkers.
   - "MISLEADING": Claim distorts facts, quotes out of context, or pairs recycled imagery with false election dates/events.
   - "UNVERIFIED": Insufficient, unretrieved, conflicting, or irrelevant evidence.
   - "NOT_CHECKABLE": Pure subjective opinion, value judgement, or future speculation.
5. CONSERVATIVE CONFIDENCE:
   - Do not assign high confidence (>0.75) unless at least one independently retrieved official or IFCN fact-check passage directly addresses the claim.
6. FORMAT: Return strictly valid JSON:
   {
     "verdict": "SUPPORTED" | "CONTRADICTED" | "MISLEADING" | "UNVERIFIED" | "NOT_CHECKABLE",
     "confidence": number,
     "reasoning": string,
     "usedEvidenceIds": string[]
   }`;

export function buildClaimJudgementPrompt(input) {
  const { claimText, checkable, language = "en", evidence = [], imageFlags = [] } = input;

  const formattedEvidence =
    evidence.length === 0
      ? "No external evidence retrieved."
      : evidence
          .map(
            (e, idx) =>
              `[Evidence #${idx + 1}] ID: ${e.id}
Source: ${e.sourceName} (${e.kind}) | Authority: ${e.sourceAuthority || "UNKNOWN"}
Hostname: ${e.actualHostname || "N/A"} | Independent: ${e.isIndependent !== false ? "YES" : "NO (duplicate host)"}
Retrieval Status: ${e.retrievalStatus || "UNKNOWN"} | Stance Hint: ${e.stance}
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

  return `<CLAIM_TO_VERIFY>
Text: "${claimText}"
Checkable: ${checkable ? "TRUE" : "FALSE"}
Language: ${language}
${formattedImageFlags}
</CLAIM_TO_VERIFY>

<RETRIEVED_EVIDENCE_GROUNDING>
${formattedEvidence}
</RETRIEVED_EVIDENCE_GROUNDING>

Carefully evaluate whether the retrieved evidence supports, contradicts, or fails to address the claim.
Output strictly valid JSON with keys: verdict, confidence, reasoning, usedEvidenceIds.`;
}

/**
 * Offline deterministic fallback applying the live scoring engine directly.
 */
export function mockClaimJudgement(input) {
  return computeClaimScoreAndVerdict({
    text: input.claimText,
    checkable: input.checkable,
    language: input.language,
    evidence: input.evidence,
    imageFlags: input.imageFlags,
  });
}

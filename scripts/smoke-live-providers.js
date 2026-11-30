import "dotenv/config";
import { normalizeToEnglish } from "../lib/integrations/translate";
import { generateStructuredCompletion, generateEmbeddingWithMetadata } from "../lib/ai/provider";
import { claimExtractionResultSchema, claimJudgementResultSchema } from "../lib/ai/schemas";
import {
  CLAIM_EXTRACTION_SYSTEM_PROMPT,
  buildClaimExtractionPrompt,
  validateAndAssessExtractionQuality,
} from "../lib/ai/prompts/claim-extraction.v1";
import {
  JUDGEMENT_PROMPT_VERSION,
  CLAIM_JUDGEMENT_SYSTEM_PROMPT,
  buildClaimJudgementPrompt,
} from "../lib/ai/prompts/judgement.v1";
import { searchFactCheckDatabase } from "../lib/integrations/factcheck";
import { searchOfficialEci } from "../lib/integrations/eci";
import { searchOfficialPib } from "../lib/integrations/pib";
import { searchWeb } from "../lib/integrations/search";
import { assessEvidenceSetForClaim } from "../lib/evidence/assess";
import { reconcileJudgementWithDeterministicScoring } from "../lib/scoring/score";
import {
  uploadPrivateImage,
  readStoredImageBuffer,
  deleteStoredImage,
  isObjectStorageConfigured,
} from "../lib/security/storage";

const TINY_VALID_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

async function runLiveSmokeTests() {
  if (process.env.USE_MOCKS === "true") {
    console.error("ERROR: Refusing to run live smoke tests while USE_MOCKS=true.");
    process.exit(1);
  }

  console.log("==================================================");
  console.log("🌐 SATYAVOTE AI V2 — LIVE PROVIDER SMOKE CHECKS");
  console.log("==================================================\n");

  const summary = {
    translation: "NOT_RUN",
    claimExtraction: "NOT_RUN",
    embeddings: "NOT_RUN",
    factCheckApi: "NOT_RUN",
    officialEciSearch: "NOT_RUN",
    officialPibSearch: "NOT_RUN",
    webSearchAndScrape: "NOT_RUN",
    supabaseStorageRoundtrip: "NOT_RUN",
    liveJudgementAndArbitration: "NOT_RUN",
  };

  let uploadedStorageKey = null;

  try {
    // 1. English-only Normalization Check
    const enClaim = "The Election Commission announced that citizens can also cast votes using 12 alternative photo identity documents without a physical voter ID.";
    const trans = await normalizeToEnglish(enClaim, "en");
    console.log("[1] English Normalization Status:", trans.translationStatus, "| Supported:", trans.supported);
    summary.translation = trans.supported && trans.translationStatus === "NOT_NEEDED" ? `PASS (${trans.translationStatus})` : `DEGRADED (${trans.translationStatus})`;

    // 2. Live Gemini Atomic Claim Extraction
    const extractionPrompt = buildClaimExtractionPrompt({
      rawText: trans.englishText,
      originalText: enClaim,
      originalLanguage: "en",
      language: "en",
    });
    const ext = await generateStructuredCompletion({
      prompt: extractionPrompt,
      systemPrompt: CLAIM_EXTRACTION_SYSTEM_PROMPT,
      schema: claimExtractionResultSchema,
      promptVersion: "claim-extraction.v2",
    });
    const quality = validateAndAssessExtractionQuality(ext.data, {
      language: "en",
      originalText: enClaim,
      originalLanguage: "en",
    });
    console.log(`[2] Live Extraction: valid=${quality.isValid}, claims=${quality.claims.length}`);
    summary.claimExtraction = quality.isValid && quality.claims.length > 0 ? `PASS (${quality.claims.length} claim(s))` : "WARN (0 claims)";

    // 3. Live Embedding
    const sampleClaim = quality.claims[0]?.text || "Voters without EPIC card can vote using 12 alternative ECI photo ID documents.";
    const emb = await generateEmbeddingWithMetadata(sampleClaim);
    console.log(`[3] Live Embedding: available=${emb.available}, model=${emb.model}, dim=${emb.dimensions}`);
    summary.embeddings = emb.available ? `PASS (${emb.model}, ${emb.dimensions}-dim)` : "FAIL";

    // 4. Live Google Fact Check API
    const fcResults = await searchFactCheckDatabase("Voters cannot vote without voter ID card India ECI");
    console.log(`[4] Live FactCheck API: returned=${fcResults.length}, retrieved=${fcResults.filter((r) => r.retrievalStatus === "RETRIEVED").length}`);
    summary.factCheckApi = `OK (${fcResults.length} leads, ${fcResults.filter((r) => r.retrievalStatus === "RETRIEVED").length} retrieved)`;

    // 5. Live Official ECI & PIB Host-Verified Retrieval
    const [eciResults, pibResults, webResults] = await Promise.all([
      searchOfficialEci(sampleClaim),
      searchOfficialPib(sampleClaim),
      searchWeb("Election Commission India 12 alternative photo ID documents vote without EPIC", {
        limit: 3,
        maxVerify: 3,
      }),
    ]);

    const eciRet = eciResults.filter((r) => r.retrievalStatus === "RETRIEVED").length;
    const pibRet = pibResults.filter((r) => r.retrievalStatus === "RETRIEVED").length;
    const webRet = webResults.filter((r) => r.retrievalStatus === "RETRIEVED").length;

    console.log(`[5a] Live Official ECI: leads=${eciResults.length}, retrieved=${eciRet}`);
    console.log(`[5b] Live Official PIB: leads=${pibResults.length}, retrieved=${pibRet}`);
    console.log(`[5c] Live Web Search + Retrieval: leads=${webResults.length}, retrieved=${webRet}`);
    for (const w of [...eciResults, ...pibResults, ...webResults]) {
      console.log(`    - ${w.actualHostname} | kind=${w.kind} | status=${w.retrievalStatus} | http=${w.httpStatus} | err=${w.rawJson?.retrievalError || "none"}`);
    }

    summary.officialEciSearch = `OK (${eciResults.length} leads, ${eciRet} retrieved)`;
    summary.officialPibSearch = `OK (${pibResults.length} leads, ${pibRet} retrieved)`;
    summary.webSearchAndScrape = `OK (${webResults.length} leads, ${webRet} retrieved)`;

    // 6. Live Supabase Private Storage Roundtrip (ephemeral upload -> read -> delete cleanup)
    if (isObjectStorageConfigured()) {
      const up = await uploadPrivateImage({
        buffer: TINY_VALID_PNG_BUFFER,
        mimeType: "image/png",
        ownerId: `smoke-${Date.now()}`,
      });
      uploadedStorageKey = up.storageRef;
      const readBack = await readStoredImageBuffer(uploadedStorageKey);
      const bytesMatch = Buffer.compare(TINY_VALID_PNG_BUFFER, readBack.buffer) === 0;
      const deleted = await deleteStoredImage(uploadedStorageKey);
      uploadedStorageKey = null;
      console.log(`[6] Live Supabase Storage Roundtrip: uploaded & deleted=${deleted}, bytesMatch=${bytesMatch}`);
      summary.supabaseStorageRoundtrip = bytesMatch && deleted ? "PASS (upload/read/delete)" : "FAIL";
    } else {
      summary.supabaseStorageRoundtrip = "SKIPPED (not configured)";
    }

    // 7. Live V2 Evidence Assessment + Gemini Judgement + Deterministic Reconciliation
    const allEv = [...fcResults, ...eciResults, ...pibResults, ...webResults].map((ev, i) => ({
      ...ev,
      id: `live-ev-${i}`,
    }));
    const assessed = assessEvidenceSetForClaim({ text: sampleClaim, entities: ["ECI", "Voter ID"] }, allEv);
    const judgePrompt = buildClaimJudgementPrompt({
      claimText: sampleClaim,
      originalText: enClaim,
      checkable: true,
      language: "en",
      evidence: assessed,
      imageFlags: [],
    });
    const llmJudge = await generateStructuredCompletion({
      prompt: judgePrompt,
      systemPrompt: CLAIM_JUDGEMENT_SYSTEM_PROMPT,
      schema: claimJudgementResultSchema,
      promptVersion: JUDGEMENT_PROMPT_VERSION,
    });
    const reconciled = reconcileJudgementWithDeterministicScoring({
      llmJudgement: llmJudge.data,
      storedEvidence: assessed,
      checkable: true,
      claimText: sampleClaim,
      entities: ["ECI", "Voter ID"],
    });
    console.log(
      `[7] Live Judgement & Arbitration: llm=${llmJudge.data.verdict}, final=${reconciled.verdict} @ ${reconciled.confidence}, rejectedIds=${reconciled.rejectedEvidenceIds.length}`
    );
    summary.liveJudgementAndArbitration = `PASS (final=${reconciled.verdict} @ ${reconciled.confidence})`;
  } catch (err) {
    console.error("Live smoke check encountered error:", err instanceof Error ? err.message : String(err));
  } finally {
    if (uploadedStorageKey) {
      await deleteStoredImage(uploadedStorageKey).catch(() => {});
    }
  }

  console.log("\n--- LIVE SMOKE SUMMARY ---");
  console.log(JSON.stringify(summary, null, 2));
}

runLiveSmokeTests().catch((e) => {
  console.error(e);
  process.exit(1);
});

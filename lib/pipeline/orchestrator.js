import { prisma } from "../db/prisma";
import { scrapeArticleFromUrl } from "../integrations/scrape";
import { normalizeToEnglish, detectLanguage } from "../integrations/translate";
import {
  generateStructuredCompletion,
  generateEmbeddingWithMetadata,
} from "../ai/provider";
import {
  PROMPT_VERSION,
  CLAIM_EXTRACTION_SYSTEM_PROMPT,
  buildClaimExtractionPrompt,
  mockClaimExtraction,
} from "../ai/prompts/claim-extraction.v1";
import { claimExtractionResultSchema, claimJudgementResultSchema } from "../ai/schemas";
import {
  JUDGEMENT_PROMPT_VERSION,
  CLAIM_JUDGEMENT_SYSTEM_PROMPT,
  buildClaimJudgementPrompt,
  mockClaimJudgement,
} from "../ai/prompts/judgement.v1";
import {
  aggregateSubmissionVerdicts,
  reconcileJudgementWithDeterministicScoring,
} from "../scoring/score";
import { searchFactCheckDatabase } from "../integrations/factcheck";
import { searchWeb } from "../integrations/search";
import { searchOfficialEci } from "../integrations/eci";
import { searchOfficialPib } from "../integrations/pib";
import { analyzeDomainCredibility } from "../integrations/whois";
import { markSourceIndependence } from "../integrations/provenance";
import { analyzeImageSubmission } from "../integrations/image";
import {
  readStoredImageBuffer,
  createEphemeralSignedImageUrl,
} from "../security/storage";
import {
  classifyClaimTopicAndState,
  findSimilarPublishedClaim,
  registerClaimRecurrence,
} from "../claims/matching";

/**
 * Executes the complete AI Verification Pipeline.
 * Enforces idempotent retries, persistent step states, real evidence provenance,
 * live deterministic scoring reconciliation, and mandatory human review staging.
 */
export async function runVerificationPipeline(submissionId, options = {}) {
  const startTime = Date.now();
  const { force = false } = options;
  console.log(`[Pipeline] Initiating pipeline for submission #${submissionId}`);

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
  });

  if (!submission) {
    throw new Error(`Submission #${submissionId} not found.`);
  }

  // Prevent overwriting reviewed or finalized claims unless explicit authorized recovery
  if (["PUBLISHED", "REJECTED"].includes(submission.status)) {
    return {
      success: true,
      alreadyFinalized: true,
      submissionId,
      status: submission.status,
    };
  }

  if (!force && ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED"].includes(submission.status)) {
    return {
      success: true,
      alreadyProcessed: true,
      submissionId,
      status: submission.status,
    };
  }

  // Atomic compare-and-swap lock so concurrent serverless triggers cannot race
  const staleCutoff = new Date(Date.now() - 3 * 60 * 1000);
  const lockWhere = force
    ? { id: submissionId }
    : {
        id: submissionId,
        OR: [
          { status: { in: ["RECEIVED", "FAILED"] } },
          { status: "PROCESSING", updatedAt: { lt: staleCutoff } },
        ],
      };

  const lock = await prisma.submission.updateMany({
    where: lockWhere,
    data: { status: "PROCESSING" },
  });

  if (lock.count === 0) {
    return {
      success: true,
      inProgress: true,
      submissionId,
      status: submission.status,
    };
  }

  // Determine attempt number for idempotent PipelineRun records
  const lastRun = await prisma.pipelineRun.findFirst({
    where: { submissionId },
    orderBy: { attempt: "desc" },
    select: { attempt: true },
  });
  const attempt = Math.max(options.attempt || 1, (lastRun?.attempt || 0) + 1);

  try {
    return await executeVerificationSteps(submission, startTime, attempt);
  } catch (fatalErr) {
    const errorMsg = fatalErr instanceof Error ? fatalErr.message : String(fatalErr);
    console.error(`[Pipeline] Fatal error for submission #${submissionId}:`, errorMsg);

    await prisma.submission
      .update({
        where: { id: submissionId },
        data: { status: "FAILED" },
      })
      .catch(() => {});

    await prisma.auditLog
      .create({
        data: {
          actorType: "SYSTEM",
          event: "PIPELINE_FAILED",
          entity: "Submission",
          entityId: submissionId,
          metadata: { error: errorMsg.slice(0, 500), attempt, timestamp: new Date().toISOString() },
        },
      })
      .catch(() => {});

    return {
      success: false,
      submissionId,
      status: "FAILED",
      errors: [errorMsg],
    };
  }
}

async function failStageAndSubmission(submissionId, stepRunId, errorMsg) {
  await prisma.pipelineRun.update({
    where: { id: stepRunId },
    data: {
      status: "FAILED",
      finishedAt: new Date(),
      error: errorMsg.slice(0, 1000),
    },
  });

  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: "FAILED" },
  });

  await prisma.auditLog
    .create({
      data: {
        actorType: "SYSTEM",
        event: "PIPELINE_STAGE_FAILED",
        entity: "Submission",
        entityId: submissionId,
        metadata: { stepRunId, error: errorMsg.slice(0, 400) },
      },
    })
    .catch(() => {});
}

async function executeVerificationSteps(submission, startTime, attempt) {
  const submissionId = submission.id;

  // Idempotent retry cleanup: delete ONLY unreviewed draft claims from prior interrupted runs
  await prisma.claim.deleteMany({
    where: {
      submissionId,
      finalVerdict: null,
      publishedAt: null,
      reviewedById: null,
    },
  });

  let rawContent = submission.rawText || "";
  let workingLanguage = submission.language || "en";

  // STEP 1: CONTENT EXTRACTION
  const step1Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "CONTENT_EXTRACTION",
      attempt,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  try {
    if (submission.type === "LINK" && submission.url) {
      console.log(`[Pipeline] Scraping web article from ${submission.url}`);
      const article = await scrapeArticleFromUrl(submission.url);
      rawContent = `${article.title}\n\n${article.mainText}`;

      await prisma.submission.update({
        where: { id: submissionId },
        data: { rawText: rawContent.slice(0, 15000) },
      });
    } else if (
      submission.type === "IMAGE" &&
      (submission.imageStorageKey || submission.imageUrl)
    ) {
      console.log(`[Pipeline] Performing forensic image analysis for submission #${submissionId}`);
      const imageRun = await prisma.pipelineRun.create({
        data: {
          submissionId,
          step: "IMAGE_ANALYSIS",
          attempt,
          status: "RUNNING",
          startedAt: new Date(),
        },
      });

      try {
        let imagePayload = submission.imageUrl;
        let signedImageUrl = null;

        if (submission.imageStorageKey) {
          const stored = await readStoredImageBuffer(submission.imageStorageKey);
          imagePayload = stored.buffer;
          signedImageUrl = await createEphemeralSignedImageUrl(submission.imageStorageKey, 60);
        }

        const imageAnalysis = await analyzeImageSubmission(
          imagePayload,
          submission.rawText,
          submission.id,
          {
            mimeType: submission.imageMimeType,
            signedImageUrl,
          }
        );

        await prisma.imageAnalysis.upsert({
          where: { submissionId },
          update: {
            ocrText: imageAnalysis.ocr.text,
            exifJson: imageAnalysis.exif,
            reverseSearchJson: imageAnalysis.reverseSearch,
            aiGeneratedScore: imageAnalysis.aiGeneration.score,
            perceptualHash: imageAnalysis.perceptualHash,
            flags: imageAnalysis.flags,
          },
          create: {
            submissionId,
            ocrText: imageAnalysis.ocr.text,
            exifJson: imageAnalysis.exif,
            reverseSearchJson: imageAnalysis.reverseSearch,
            aiGeneratedScore: imageAnalysis.aiGeneration.score,
            perceptualHash: imageAnalysis.perceptualHash,
            flags: imageAnalysis.flags,
          },
        });

        if (imageAnalysis.ocr.text && imageAnalysis.ocr.text.trim().length > 0) {
          rawContent = submission.rawText
            ? `${imageAnalysis.ocr.text}\n\n${submission.rawText}`
            : imageAnalysis.ocr.text;

          await prisma.submission.update({
            where: { id: submissionId },
            data: { rawText: rawContent.slice(0, 15000) },
          });
        }

        await prisma.pipelineRun.update({
          where: { id: imageRun.id },
          data: { status: "COMPLETED", finishedAt: new Date() },
        });
      } catch (imgErr) {
        const imgErrMsg = imgErr instanceof Error ? imgErr.message : String(imgErr);
        console.error(`[Pipeline] IMAGE_ANALYSIS failed:`, imgErrMsg);
        await failStageAndSubmission(submissionId, imageRun.id, imgErrMsg);
        await failStageAndSubmission(submissionId, step1Run.id, `Image analysis aborted: ${imgErrMsg}`);
        return {
          success: false,
          submissionId,
          claimsCount: 0,
          status: "FAILED",
          errors: [imgErrMsg],
        };
      }
    }

    if (!rawContent || rawContent.trim().length === 0) {
      throw new Error("No readable text found for claim extraction.");
    }

    const detected = detectLanguage(rawContent);
    workingLanguage = detected;

    const translation = await normalizeToEnglish(rawContent, detected);
    rawContent = translation.englishText;

    await prisma.pipelineRun.update({
      where: { id: step1Run.id },
      data: { status: "COMPLETED", finishedAt: new Date() },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step1Run.id, errorMsg);
    return {
      success: false,
      submissionId,
      claimsCount: 0,
      status: "FAILED",
      errors: [errorMsg],
    };
  }

  // STEP 2: ATOMIC CLAIM EXTRACTION
  const step2Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "CLAIM_EXTRACTION",
      attempt,
      status: "RUNNING",
      promptVersion: PROMPT_VERSION,
      startedAt: new Date(),
    },
  });

  let extractedClaimsList = [];

  try {
    const prompt = buildClaimExtractionPrompt({
      rawText: rawContent,
      language: workingLanguage,
      sourceUrl: submission.url,
    });

    const completion = await generateStructuredCompletion({
      prompt,
      systemPrompt: CLAIM_EXTRACTION_SYSTEM_PROMPT,
      schema: claimExtractionResultSchema,
      promptVersion: PROMPT_VERSION,
      fallbackMock: () => mockClaimExtraction(rawContent, workingLanguage),
    });

    extractedClaimsList = completion.data.claims;

    if (extractedClaimsList.length === 0) {
      extractedClaimsList = [
        {
          text: rawContent.slice(0, 250),
          checkable: true,
          type: "FACTUAL",
          language: workingLanguage,
          entities: [],
        },
      ];
    }

    await prisma.pipelineRun.update({
      where: { id: step2Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        promptVersion: completion.promptVersion,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step2Run.id, errorMsg);
    return {
      success: false,
      submissionId,
      claimsCount: 0,
      status: "FAILED",
      errors: [errorMsg],
    };
  }

  // STEP 3: EMBEDDING GENERATION & CLAIM CREATION (No silent lexical fallback in live mode)
  const step3Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "EMBEDDING_GENERATION",
      attempt,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  let embeddingDegradedReason = null;

  try {
    for (const item of extractedClaimsList) {
      let embeddingResult = { vector: [], model: null, dimensions: 0, available: false };
      try {
        embeddingResult = await generateEmbeddingWithMetadata(item.text);
      } catch (embErr) {
        embeddingDegradedReason = embErr instanceof Error ? embErr.message : String(embErr);
        console.warn(`[Pipeline] Semantic embedding unavailable; continuing safely without semantic dedup:`, embeddingDegradedReason);
      }

      const { topic, state } = classifyClaimTopicAndState(item.text);

      await prisma.claim.create({
        data: {
          submissionId,
          text: item.text,
          originalText: item.originalText || (workingLanguage !== "en" ? rawContent.slice(0, 300) : null),
          language: item.language || workingLanguage,
          checkable: item.checkable,
          embedding: embeddingResult.available ? embeddingResult.vector : [],
          embeddingModel: embeddingResult.available ? embeddingResult.model : null,
          embeddingDim: embeddingResult.available ? embeddingResult.dimensions : 0,
          isDemo: submission.isDemo,
          topic,
          state,
          aiVerdict: "UNVERIFIED",
          aiConfidence: 0.0,
          aiReasoning: `Extracted as ${item.type} statement. Pending evidence gathering.`,
        },
      });
    }

    await prisma.pipelineRun.update({
      where: { id: step3Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        error: embeddingDegradedReason ? `Semantic matching disabled: ${embeddingDegradedReason.slice(0, 300)}` : null,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step3Run.id, errorMsg);
    return {
      success: false,
      submissionId,
      claimsCount: 0,
      status: "FAILED",
      errors: [errorMsg],
    };
  }

  // KNOWLEDGE REUSE CHECK (strict model/dimension/jurisdiction/evidence/freshness match)
  let totalEvidenceGathered = 0;

  try {
    const claimsToCheck = await prisma.claim.findMany({
      where: { submissionId },
    });

    for (const c of claimsToCheck) {
      if (c.embedding && c.embedding.length > 0 && c.embeddingModel) {
        const similarityResult = await findSimilarPublishedClaim(
          c.embedding,
          undefined,
          c.id,
          { state: c.state, topic: c.topic, embeddingModel: c.embeddingModel }
        );

        if (similarityResult.matchFound && similarityResult.matchedClaim) {
          const matched = similarityResult.matchedClaim;
          const recurrence = await registerClaimRecurrence(
            matched.id,
            submissionId,
            similarityResult.similarityScore
          );

          const clonedEvidenceIds = [];
          if (matched.evidence && matched.evidence.length > 0) {
            for (const prevEv of matched.evidence) {
              const createdEv = await prisma.evidence.create({
                data: {
                  claimId: c.id,
                  kind: prevEv.kind,
                  sourceName: prevEv.sourceName,
                  url: prevEv.url,
                  originalUrl: prevEv.originalUrl || prevEv.url,
                  canonicalUrl: prevEv.canonicalUrl || prevEv.url,
                  actualHostname: prevEv.actualHostname,
                  publisher: prevEv.publisher,
                  sourceCategory: prevEv.sourceCategory,
                  title: prevEv.title,
                  snippet: prevEv.snippet,
                  exactPassage: prevEv.exactPassage,
                  stance: prevEv.stance,
                  retrievedAt: prevEv.retrievedAt, // Preserve original retrieval timestamp!
                  publicationTimestamp: prevEv.publicationTimestamp,
                  contentHash: prevEv.contentHash,
                  retrievalStatus: prevEv.retrievalStatus,
                  retrievalMethod: prevEv.retrievalMethod,
                  httpStatus: prevEv.httpStatus,
                  contentType: prevEv.contentType,
                  sourceAuthority: prevEv.sourceAuthority,
                  isIndependent: prevEv.isIndependent,
                  reusedFromClaimId: matched.id,
                  rawJson: prevEv.rawJson || undefined,
                },
              });
              clonedEvidenceIds.push(createdEv.id);
              totalEvidenceGathered++;
            }
          }

          await prisma.claim.update({
            where: { id: c.id },
            data: {
              matchedClaimId: matched.id,
              similarityScore: similarityResult.similarityScore,
              aiVerdict: matched.finalVerdict || matched.aiVerdict,
              aiConfidence: Math.max(0.85, matched.aiConfidence),
              usedEvidenceIds: clonedEvidenceIds,
              aiReasoning: `Provisional match: Similar claim already verified by human fact-checker #${matched.id.slice(0, 8)} ("${matched.text}", Official Verdict: ${matched.finalVerdict}) with ${Math.round(similarityResult.similarityScore * 100)}% similarity (Recirculated ${recurrence}x). Requires human confirmation before publication.`,
            },
          });
        }
      }
    }
  } catch (dupErr) {
    console.warn("[Pipeline] Duplicate detection skipped due to error:", dupErr);
  }

  // STEP 4: EVIDENCE GATHERING WITH REAL PROVENANCE VERIFICATION
  const step4Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "EVIDENCE_GATHERING",
      attempt,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  try {
    const claims = await prisma.claim.findMany({
      where: { submissionId },
    });

    for (const claim of claims) {
      const urlMatch = claim.text.match(
        /https?:\/\/[^\s]+|[a-zA-Z0-9.-]+\.(?:com|org|in|gov\.in|net|edu)/i
      );
      const targetDomain = submission.url || (urlMatch ? urlMatch[0] : null);

      const providerPromises = [
        searchFactCheckDatabase(claim.text),
        searchOfficialEci(claim.text),
        searchOfficialPib(claim.text),
        searchWeb(claim.text),
      ];
      if (targetDomain) {
        providerPromises.push(analyzeDomainCredibility(targetDomain).then((res) => [res.evidence]));
      }

      const settled = await Promise.allSettled(providerPromises);

      const collected = [];
      let rejectedCount = 0;

      for (const outcome of settled) {
        if (outcome.status === "fulfilled") {
          collected.push(...outcome.value);
        } else {
          rejectedCount++;
          console.warn(`[Pipeline] Evidence provider error for claim #${claim.id}:`, outcome.reason);
        }
      }

      if (rejectedCount === settled.length) {
        throw new Error("All external evidence retrieval providers failed.");
      }

      // Deduplicate URLs and tag host/content-hash independence
      const seenUrls = new Set();
      const deduped = [];
      for (const item of collected) {
        const key = item.url ? item.url.trim().toLowerCase() : `${item.sourceName}:${item.title}`;
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        deduped.push(item);
      }

      const withIndependence = markSourceIndependence(deduped);

      const evidenceRecords = withIndependence.map((item) => ({
        claimId: claim.id,
        kind: item.kind,
        sourceName: item.sourceName,
        url: item.url || null,
        originalUrl: item.originalUrl || item.url || null,
        canonicalUrl: item.canonicalUrl || null,
        actualHostname: item.actualHostname || null,
        publisher: item.publisher || item.sourceName,
        sourceCategory: item.sourceCategory || null,
        title: item.title || null,
        snippet: item.snippet || null,
        exactPassage: item.exactPassage || null,
        stance: item.stance || "NEUTRAL",
        retrievedAt: item.retrievedAt ? new Date(item.retrievedAt) : new Date(),
        publicationTimestamp: item.publicationTimestamp ? new Date(item.publicationTimestamp) : null,
        contentHash: item.contentHash || null,
        retrievalStatus: item.retrievalStatus || "DISCOVERED_UNRETRIEVED",
        retrievalMethod: item.retrievalMethod || null,
        httpStatus: item.httpStatus ?? null,
        contentType: item.contentType || null,
        sourceAuthority: item.sourceAuthority || "UNKNOWN",
        isIndependent: item.isIndependent ?? true,
        rawJson: item.rawJson || undefined,
      }));

      if (evidenceRecords.length > 0) {
        await prisma.evidence.createMany({ data: evidenceRecords });
        totalEvidenceGathered += evidenceRecords.length;
      }
    }

    await prisma.pipelineRun.update({
      where: { id: step4Run.id },
      data: { status: "COMPLETED", finishedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "SYSTEM",
        event: "PIPELINE_EVIDENCE_GATHERED",
        entity: "Submission",
        entityId: submissionId,
        metadata: {
          totalEvidenceGathered,
          claimsCount: claims.length,
          attempt,
        },
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step4Run.id, errorMsg);
    return {
      success: false,
      submissionId,
      claimsCount: 0,
      status: "FAILED",
      errors: [errorMsg],
    };
  }

  // STEP 5: AI JUDGEMENT + EVIDENCE ID VALIDATION + LIVE DETERMINISTIC SCORING
  const step5Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "AI_JUDGEMENT",
      attempt,
      status: "RUNNING",
      promptVersion: JUDGEMENT_PROMPT_VERSION,
      startedAt: new Date(),
    },
  });

  try {
    const claimsWithEvidence = await prisma.claim.findMany({
      where: { submissionId },
      include: { evidence: true },
    });

    const imageAnalysis = await prisma.imageAnalysis.findUnique({
      where: { submissionId },
    });
    const imageFlags = imageAnalysis?.flags || [];

    for (const claim of claimsWithEvidence) {
      if (claim.matchedClaimId) {
        continue;
      }

      const prompt = buildClaimJudgementPrompt({
        claimText: claim.text,
        checkable: claim.checkable,
        language: claim.language,
        evidence: claim.evidence,
        imageFlags,
      });

      const llmResult = await generateStructuredCompletion({
        prompt,
        systemPrompt: CLAIM_JUDGEMENT_SYSTEM_PROMPT,
        schema: claimJudgementResultSchema,
        promptVersion: JUDGEMENT_PROMPT_VERSION,
        fallbackMock: () =>
          mockClaimJudgement({
            claimText: claim.text,
            checkable: claim.checkable,
            language: claim.language,
            evidence: claim.evidence,
            imageFlags,
          }),
      });

      // Layer 3 + Layer 4 + Layer 5: validate Evidence IDs + enforce deterministic bounds
      const reconciled = reconcileJudgementWithDeterministicScoring({
        llmJudgement: llmResult.data,
        storedEvidence: claim.evidence,
        checkable: claim.checkable,
        imageFlags,
        claimText: claim.text,
      });

      await prisma.claim.update({
        where: { id: claim.id },
        data: {
          aiVerdict: reconciled.verdict,
          aiConfidence: reconciled.confidence,
          aiReasoning: reconciled.reasoning,
          usedEvidenceIds: reconciled.usedEvidenceIds,
        },
      });
    }

    await prisma.pipelineRun.update({
      where: { id: step5Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        promptVersion: JUDGEMENT_PROMPT_VERSION,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step5Run.id, errorMsg);
    return {
      success: false,
      submissionId,
      claimsCount: 0,
      status: "FAILED",
      errors: [errorMsg],
    };
  }

  // Stage ONLY to provisional AI_SUGGESTED — NEVER publish automatically
  const allFinalClaims = await prisma.claim.findMany({
    where: { submissionId },
  });
  const summary = aggregateSubmissionVerdicts(allFinalClaims);

  const updatedSubmission = await prisma.submission.update({
    where: { id: submissionId },
    data: { status: "AI_SUGGESTED" },
  });

  const durationMs = Date.now() - startTime;
  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      event: "PIPELINE_JUDGEMENT_COMPLETED",
      entity: "Submission",
      entityId: submissionId,
      metadata: {
        attempt,
        claimsCount: allFinalClaims.length,
        summaryVerdict: summary.summaryVerdict,
        overallConfidence: summary.overallConfidence,
        summaryText: summary.summaryText,
        verdictCounts: summary.verdictCounts,
        promptVersion: JUDGEMENT_PROMPT_VERSION,
        durationMs,
        finalStatus: updatedSubmission.status,
      },
    },
  });

  return {
    success: true,
    submissionId,
    claimsCount: allFinalClaims.length,
    evidenceCount: totalEvidenceGathered,
    summaryVerdict: summary.summaryVerdict,
    overallConfidence: summary.overallConfidence,
    status: updatedSubmission.status,
  };
}

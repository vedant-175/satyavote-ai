import crypto from "crypto";
import { prisma } from "../db/prisma";
import { scrapeArticleFromUrl } from "../integrations/scrape";
import { normalizeToEnglish, analyzeLanguageProfile } from "../integrations/translate";
import {
  generateStructuredCompletion,
  generateEmbeddingWithMetadata,
} from "../ai/provider";
import {
  PROMPT_VERSION,
  CLAIM_EXTRACTION_SYSTEM_PROMPT,
  buildClaimExtractionPrompt,
  extractClaimsDeterministically,
  mockClaimExtraction,
  validateAndAssessExtractionQuality,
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
import { assessEvidenceSetForClaim } from "../evidence/assess";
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
import { assessElectionScope } from "../domain/election-scope";

function redactPipelineLogError(message = "") {
  return String(message || "")
    .replace(/(key|token|secret|password|authorization)=([^\s&]+)/gi, "$1=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .slice(0, 600);
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await mapper(items[idx], idx);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), Math.max(1, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

async function hasActiveJobLease(options) {
  if (!options?.jobId || !options?.leaseOwner) return true;
  const current = await prisma.pipelineJob.findUnique({
    where: { id: options.jobId },
    select: { status: true, lockOwner: true },
  });
  return Boolean(current && current.status === "RUNNING" && current.lockOwner === options.leaseOwner);
}

/**
 * Executes the complete AI Verification Engine V2 pipeline.
 * Enforces:
 * - Traceable stage states with traceId & evidence funnel metrics
 * - Zero fake claim synthesis on empty/failed extraction
 * - Zero mock translation fallback in live mode
 * - Strict separation of Discovery -> Retrieval -> Extraction -> Relevance -> Entailment -> Independence -> Authority -> Freshness
 * - Authoritative deterministic verdict arbitration & mandatory human review staging
 */
export async function runVerificationPipeline(submissionId, options = {}) {
  const startTime = Date.now();
  const { force = false } = options;
  const traceId = crypto.randomUUID();
  console.log(`[Pipeline][trace=${traceId}] Initiating verification for submission #${submissionId}`);

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
  });

  if (!submission) {
    throw new Error(`Submission #${submissionId} not found.`);
  }

  if (["PUBLISHED", "REJECTED"].includes(submission.status)) {
    return {
      success: true,
      alreadyFinalized: true,
      submissionId,
      traceId,
      status: submission.status,
    };
  }

  if (!force && ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED"].includes(submission.status)) {
    return {
      success: true,
      alreadyProcessed: true,
      submissionId,
      traceId,
      status: submission.status,
    };
  }

  const staleCutoff = new Date(Date.now() - 90 * 1000);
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
      success: false,
      inProgress: true,
      submissionId,
      traceId,
      status: submission.status,
      errors: [`Submission #${submissionId} is currently locked by an active pipeline run.`],
    };
  }

  await prisma.pipelineRun
    .updateMany({
      where: { submissionId, status: "RUNNING" },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        error: "Superseded after prior worker timeout.",
      },
    })
    .catch(() => {});

  const lastRun = await prisma.pipelineRun.findFirst({
    where: { submissionId },
    orderBy: { attempt: "desc" },
    select: { attempt: true },
  });
  const attempt = Math.max(options.attempt || 1, (lastRun?.attempt || 0) + 1);

  try {
    return await executeVerificationSteps(submission, startTime, attempt, traceId, options);
  } catch (fatalErr) {
    const errorMsg = redactPipelineLogError(fatalErr instanceof Error ? fatalErr.message : String(fatalErr));
    console.error(`[Pipeline][trace=${traceId}] Fatal error for submission #${submissionId}:`, errorMsg);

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
          metadata: { traceId, error: errorMsg, attempt, timestamp: new Date().toISOString() },
        },
      })
      .catch(() => {});

    return {
      success: false,
      submissionId,
      traceId,
      status: "FAILED",
      errors: [errorMsg],
    };
  }
}

async function rejectSubmissionOutOfScope({
  submission,
  stepRunId,
  reason,
  traceId = null,
  details = {},
  options = {},
}) {
  const safeReason = redactPipelineLogError(
    `Automatically Rejected (Not Election-Related): ${reason || "Content does not relate to elections or voting."}`
  );
  const leaseValid = await hasActiveJobLease(options);
  if (!leaseValid) {
    return {
      success: false,
      leaseLost: true,
      submissionId: submission.id,
      traceId,
      status: "FAILED",
      errors: ["Worker lease ownership lost before rejection persistence."],
    };
  }

  await prisma.pipelineRun.update({
    where: { id: stepRunId },
    data: {
      status: "FAILED",
      finishedAt: new Date(),
      error: safeReason,
    },
  });

  await prisma.submission.update({
    where: { id: submission.id },
    data: { status: "REJECTED" },
  });

  await prisma.auditLog
    .create({
      data: {
        actorType: "SYSTEM",
        event: "SUBMISSION_AUTO_REJECTED",
        entity: "Submission",
        entityId: submission.id,
        metadata: {
          stepRunId,
          traceId,
          submissionType: submission.type,
          reason: safeReason,
          ...details,
        },
      },
    })
    .catch(() => {});

  console.log(
    `[Pipeline][trace=${traceId}] Automatically rejected non-election submission #${submission.id}: ${safeReason}`
  );

  return {
    success: true,
    rejected: true,
    rejectionReason: safeReason,
    submissionId: submission.id,
    traceId,
    claimsCount: 0,
    evidenceCount: 0,
    status: "REJECTED",
  };
}

async function failStageAndSubmission(submissionId, stepRunId, errorMsg, traceId = null, targetStatus = "FAILED") {
  const safeErr = redactPipelineLogError(errorMsg);
  await prisma.pipelineRun.update({
    where: { id: stepRunId },
    data: {
      status: "FAILED",
      finishedAt: new Date(),
      error: safeErr,
    },
  });

  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: targetStatus },
  });

  await prisma.auditLog
    .create({
      data: {
        actorType: "SYSTEM",
        event: targetStatus === "IN_REVIEW" ? "PIPELINE_NEEDS_REVIEW" : "PIPELINE_STAGE_FAILED",
        entity: "Submission",
        entityId: submissionId,
        metadata: { stepRunId, traceId, error: safeErr, targetStatus },
      },
    })
    .catch(() => {});
}

async function executeVerificationSteps(submission, startTime, attempt, traceId, options = {}) {
  const submissionId = submission.id;

  // Idempotent retry cleanup: remove ONLY unreviewed draft claims from prior interrupted attempts
  await prisma.claim.deleteMany({
    where: {
      submissionId,
      finalVerdict: null,
      publishedAt: null,
      reviewedById: null,
    },
  });

  let originalRawContent = submission.rawText || "";
  let normalizedContent = originalRawContent;
  let workingLanguage = submission.language || "en";
  let detectedLanguage = workingLanguage;
  let translationMeta = {
    translated: false,
    translationProvider: "NONE_NEEDED",
    translationStatus: "NOT_NEEDED",
    translationFidelity: { passed: true, score: 1.0, issues: [] },
    translationLimitations: [],
    translationError: null,
    requiresTranslationReview: false,
    translationFailed: false,
    originalLanguageSearchRecommended: false,
    isMixedLanguage: false,
    hintMismatch: false,
  };

  // STEP 1: CONTENT EXTRACTION & ENGLISH-ONLY VALIDATION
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
      console.log(`[Pipeline][trace=${traceId}] Scraping web article from ${submission.url}`);
      try {
        const article = await scrapeArticleFromUrl(submission.url);
        const scrapedText = `${article.title || ""}\n\n${article.mainText || ""}`.trim();
        originalRawContent = submission.rawText?.trim()
          ? `${scrapedText}\n\nAdditional Context: ${submission.rawText.trim()}`
          : scrapedText;
        normalizedContent = originalRawContent;

        await prisma.submission.update({
          where: { id: submissionId },
          data: { rawText: originalRawContent.slice(0, 15000) },
        });
      } catch (scrapeErr) {
        const scrapeMsg = redactPipelineLogError(
          scrapeErr instanceof Error ? scrapeErr.message : String(scrapeErr)
        );
        console.warn(`[Pipeline][trace=${traceId}] URL scrape failed (${scrapeMsg}); checking fallback context.`);
        if (!submission.rawText || submission.rawText.trim().length === 0) {
          throw scrapeErr;
        }
        originalRawContent = submission.rawText.trim();
        normalizedContent = originalRawContent;
      }
    } else if (
      submission.type === "IMAGE" &&
      (submission.imageStorageKey || submission.imageUrl)
    ) {
      console.log(`[Pipeline][trace=${traceId}] Forensic image analysis for submission #${submissionId}`);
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

        if (!imageAnalysis.isElectionRelated) {
          const scopeMsg =
            imageAnalysis.scopeReason ||
            "Uploaded image does not contain election, voting, candidate, or civic electoral content.";
          await prisma.pipelineRun.update({
            where: { id: imageRun.id },
            data: {
              status: "FAILED",
              finishedAt: new Date(),
              error: redactPipelineLogError(`Automatically Rejected (Not Election-Related): ${scopeMsg}`),
            },
          });

          return await rejectSubmissionOutOfScope({
            submission,
            stepRunId: step1Run.id,
            reason: scopeMsg,
            traceId,
            details: {
              stage: "IMAGE_ANALYSIS",
              visualDescription: imageAnalysis.ocr?.visualDescription || null,
            },
            options,
          });
        }

        if (imageAnalysis.ocr.text && imageAnalysis.ocr.text.trim().length > 0) {
          originalRawContent = submission.rawText
            ? `${imageAnalysis.ocr.text}\n\n${submission.rawText}`
            : imageAnalysis.ocr.text;
          normalizedContent = originalRawContent;

          await prisma.submission.update({
            where: { id: submissionId },
            data: { rawText: originalRawContent.slice(0, 15000) },
          });
        }

        await prisma.pipelineRun.update({
          where: { id: imageRun.id },
          data: {
            status: "COMPLETED",
            finishedAt: new Date(),
          },
        });
      } catch (imgErr) {
        const imgErrMsg = imgErr instanceof Error ? imgErr.message : String(imgErr);
        await failStageAndSubmission(submissionId, imageRun.id, imgErrMsg, traceId);
        await failStageAndSubmission(submissionId, step1Run.id, `Image analysis aborted: ${imgErrMsg}`, traceId);
        return {
          success: false,
          submissionId,
          traceId,
          claimsCount: 0,
          status: "FAILED",
          errors: [redactPipelineLogError(imgErrMsg)],
        };
      }
    }

    if (!originalRawContent || originalRawContent.trim().length === 0) {
      return await rejectSubmissionOutOfScope({
        submission,
        stepRunId: step1Run.id,
        reason: "No readable election-related text or visual content could be extracted from the submission.",
        traceId,
        details: { stage: "CONTENT_EXTRACTION" },
        options,
      });
    }

    const domainScope = await assessElectionScope(originalRawContent, {
      sourceType: submission.type,
    });
    if (!domainScope.indeterminate && !domainScope.isElectionRelated) {
      return await rejectSubmissionOutOfScope({
        submission,
        stepRunId: step1Run.id,
        reason: domainScope.reason,
        traceId,
        details: {
          stage: "CONTENT_SCOPE",
          classifierSource: domainScope.source,
          confidence: domainScope.confidence,
        },
        options,
      });
    }

    const langProfile = analyzeLanguageProfile(originalRawContent, submission.language);
    detectedLanguage = langProfile.detectedLanguage;
    workingLanguage = detectedLanguage;

    const translation = await normalizeToEnglish(originalRawContent, submission.language || detectedLanguage);
    normalizedContent = translation.englishText;
    translationMeta = {
      translated: translation.translated,
      translationProvider: translation.translationProvider || "UNKNOWN",
      translationStatus: translation.translationStatus,
      translationFidelity: translation.translationFidelity || { passed: true, score: 1.0, issues: [] },
      translationLimitations: translation.translationLimitations || [],
      translationError: translation.translationError,
      requiresTranslationReview: translation.requiresTranslationReview,
      translationFailed: Boolean(translation.translationFailed),
      originalLanguageSearchRecommended: translation.originalLanguageSearchRecommended,
      isMixedLanguage: translation.isMixedLanguage,
      hintMismatch: translation.hintMismatch,
    };

    await prisma.pipelineRun.update({
      where: { id: step1Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        error: translationMeta.translationFailed
          ? `Translation degraded: ${redactPipelineLogError(translationMeta.translationError)}`
          : null,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step1Run.id, errorMsg, traceId);
    return {
      success: false,
      submissionId,
      traceId,
      claimsCount: 0,
      status: "FAILED",
      errors: [redactPipelineLogError(errorMsg)],
    };
  }

  // ENGLISH-ONLY SAFETY GATE: Never run automated verdicts on unsupported non-English content
  if (translationMeta.translationFailed || (translationMeta.requiresTranslationReview && !translationMeta.translationFidelity?.passed)) {
    const { topic, state } = classifyClaimTopicAndState(originalRawContent);
    const createdClaim = await prisma.claim.create({
      data: {
        submissionId,
        text: originalRawContent.slice(0, 600),
        originalText: originalRawContent.slice(0, 1200),
        language: detectedLanguage || workingLanguage,
        checkable: true,
        isDemo: submission.isDemo,
        topic,
        state,
        aiVerdict: "UNVERIFIED",
        aiConfidence: 0.0,
        aiReasoning:
          "English-only verification mode: non-English content is not supported for automated verification; original wording preserved and routed to human review.",
      },
    });

    await prisma.auditLog
      .create({
        data: {
          actorType: "SYSTEM",
          event: "CLAIM_V2_ASSESSMENT",
          entity: "Claim",
          entityId: createdClaim.id,
          metadata: {
            traceId,
            submissionId,
            claimType: "FACTUAL",
            entities: [],
            translationMeta,
            arbitrationCategory: "NEEDS_REVIEW",
            limitations: translationMeta.translationLimitations || [
              "Translation failure blocked automated verification.",
            ],
          },
        },
      })
      .catch(() => {});

    await prisma.submission.update({
      where: { id: submissionId },
      data: { status: "IN_REVIEW" },
    });

    return {
      success: true,
      verified: false,
      pipelineOutcome: "TRANSLATION_DEGRADATION",
      requiresTranslationReview: true,
      submissionId,
      traceId,
      claimsCount: 1,
      evidenceCount: 0,
      summaryVerdict: "UNVERIFIED",
      overallConfidence: 0.0,
      status: "IN_REVIEW",
    };
  }

  // STEP 2: ATOMIC CLAIM EXTRACTION & STRICT QUALITY VALIDATION (NO 250-CHAR SYNTHESIS!)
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
  let extractionContext = null;

  try {
    const prompt = buildClaimExtractionPrompt({
      rawText: normalizedContent,
      originalText: originalRawContent,
      originalLanguage: detectedLanguage,
      language: workingLanguage,
      sourceUrl: submission.url,
    });

    let completion;
    let extractionDegradedReason = null;
    try {
      completion = await generateStructuredCompletion({
        prompt,
        systemPrompt: CLAIM_EXTRACTION_SYSTEM_PROMPT,
        schema: claimExtractionResultSchema,
        promptVersion: PROMPT_VERSION,
        fallbackMock: () => mockClaimExtraction(normalizedContent, workingLanguage, originalRawContent),
      });
    } catch (extractErr) {
      extractionDegradedReason = redactPipelineLogError(
        extractErr instanceof Error ? extractErr.message : String(extractErr)
      );
      console.warn(
        `[Pipeline][trace=${traceId}] AI claim extraction unavailable (${extractionDegradedReason}); using deterministic sentence decomposition.`
      );
      completion = {
        data: extractClaimsDeterministically(normalizedContent, workingLanguage, originalRawContent),
        promptVersion: `${PROMPT_VERSION}:deterministic-fallback`,
      };
    }

    let quality = validateAndAssessExtractionQuality(completion.data, {
      language: workingLanguage,
      originalText: originalRawContent,
      originalLanguage: detectedLanguage,
    });

    if ((!quality.isValid || quality.claims.length === 0) && !String(completion.promptVersion || "").includes("deterministic-fallback")) {
      const detFallback = extractClaimsDeterministically(normalizedContent, workingLanguage, originalRawContent);
      const detQuality = validateAndAssessExtractionQuality(detFallback, {
        language: workingLanguage,
        originalText: originalRawContent,
        originalLanguage: detectedLanguage,
      });
      if (detQuality.isValid && detQuality.claims.length > 0) {
        extractionDegradedReason =
          extractionDegradedReason ||
          quality.reason ||
          "AI extractor returned no structured claims; preserved submitted statement via deterministic decomposition.";
        completion = {
          data: detFallback,
          promptVersion: `${PROMPT_VERSION}:deterministic-fallback`,
        };
        quality = detQuality;
      }
    }

    extractionContext = quality.extractedContext;

    if (!quality.isValid || quality.claims.length === 0) {
      // Safe V2 behavior: NEVER invent a synthetic claim from rawContent.slice(0, 250)!
      await failStageAndSubmission(
        submissionId,
        step2Run.id,
        quality.reason || "No verifiable or structured claims extracted; manual review required.",
        traceId,
        "IN_REVIEW"
      );

      return {
        success: true,
        needsReview: true,
        submissionId,
        traceId,
        claimsCount: 0,
        evidenceCount: 0,
        summaryVerdict: "UNVERIFIED",
        overallConfidence: 0.0,
        status: "IN_REVIEW",
        extractionReason: quality.reason,
      };
    }

    extractedClaimsList = quality.claims;

    await prisma.pipelineRun.update({
      where: { id: step2Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        promptVersion: completion.promptVersion,
        error: extractionDegradedReason
          ? `Deterministic extraction fallback used: ${extractionDegradedReason}`
          : null,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step2Run.id, errorMsg, traceId);
    return {
      success: false,
      submissionId,
      traceId,
      claimsCount: 0,
      status: "FAILED",
      errors: [redactPipelineLogError(errorMsg)],
    };
  }

  // STEP 3: EMBEDDING GENERATION & STRUCTURED CLAIM PERSISTENCE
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
  const claimExtractionContextMap = new Map();

  try {
    // Clear any un-adjudicated partial claims left over from an earlier timed-out attempt
    await prisma.claim.deleteMany({
      where: {
        submissionId,
        finalVerdict: null,
        reviewedById: null,
      },
    });

    const embeddedResults = await mapWithConcurrency(extractedClaimsList, 4, async (item) => {
      let embeddingResult = { vector: [], model: null, dimensions: 0, available: false };
      try {
        embeddingResult = await generateEmbeddingWithMetadata(item.text);
      } catch (embErr) {
        embeddingDegradedReason = embErr instanceof Error ? embErr.message : String(embErr);
      }
      return { item, embeddingResult };
    });

    for (const { item, embeddingResult } of embeddedResults) {

      const { topic, state } = classifyClaimTopicAndState(item.text);
      const effectiveLanguage = item.language || detectedLanguage || workingLanguage;

      const createdClaim = await prisma.claim.create({
        data: {
          submissionId,
          text: item.text,
          originalText:
            item.originalText ||
            (detectedLanguage !== "en" ? originalRawContent.slice(0, 400) : null),
          language: effectiveLanguage,
          checkable: item.checkable,
          embedding: embeddingResult.available ? embeddingResult.vector : [],
          embeddingModel: embeddingResult.available ? embeddingResult.model : null,
          embeddingDim: embeddingResult.available ? embeddingResult.dimensions : 0,
          isDemo: submission.isDemo,
          topic,
          state,
          aiVerdict: item.checkable ? "UNVERIFIED" : "NOT_CHECKABLE",
          aiConfidence: item.checkable ? 0.0 : 1.0,
          aiReasoning: `Extracted as ${item.type} statement (${item.checkable ? "checkable" : "non-checkable"}). Pending evidence assessment.`,
        },
      });

      claimExtractionContextMap.set(createdClaim.id, {
        claimType: item.type || "FACTUAL",
        entities: item.entities || [],
        extractedContext: extractionContext,
        subject: item.subject || null,
        predicate: item.predicate || null,
        object: item.object || null,
        timeContext: item.timeContext || null,
        placeContext: item.placeContext || null,
        jurisdiction: item.jurisdiction || null,
        dates: item.dates || [],
        locations: item.locations || [],
        organizations: item.organizations || [],
        quantities: item.quantities || [],
        ambiguityReason: item.ambiguityReason || null,
        unverifiableReason: item.unverifiableReason || null,
        translationMeta,
      });
    }

    await prisma.pipelineRun.update({
      where: { id: step3Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        error: embeddingDegradedReason
          ? `Semantic matching disabled: ${redactPipelineLogError(embeddingDegradedReason)}`
          : null,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step3Run.id, errorMsg, traceId);
    return {
      success: false,
      submissionId,
      traceId,
      claimsCount: 0,
      status: "FAILED",
      errors: [redactPipelineLogError(errorMsg)],
    };
  }

  // KNOWLEDGE REUSE CHECK
  let totalEvidenceGathered = 0;

  if (!options.skipDuplicateReuse) {
    try {
    const claimsToCheck = await prisma.claim.findMany({
      where: { submissionId },
    });

    const similarityMatches = await mapWithConcurrency(
      claimsToCheck.filter((c) => c.checkable && c.embedding && c.embedding.length > 0 && c.embeddingModel),
      4,
      async (c) => {
        const similarityResult = await findSimilarPublishedClaim(
          c.embedding,
          undefined,
          c.id,
          { state: c.state, topic: c.topic, embeddingModel: c.embeddingModel, claimText: c.text }
        );
        return { c, similarityResult };
      }
    );

    for (const { c, similarityResult } of similarityMatches) {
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
                  retrievedAt: prevEv.retrievedAt,
                  publicationTimestamp: prevEv.publicationTimestamp,
                  contentHash: prevEv.contentHash,
                  retrievalStatus: prevEv.retrievalStatus,
                  retrievalMethod: prevEv.retrievalMethod,
                  httpStatus: prevEv.httpStatus,
                  contentType: prevEv.contentType,
                  sourceAuthority: prevEv.sourceAuthority,
                  relevanceScore: prevEv.relevanceScore,
                  isIndependent: prevEv.isIndependent,
                  reusedFromClaimId: matched.id,
                  rawJson: prevEv.rawJson || undefined,
                },
              });
              clonedEvidenceIds.push(createdEv.id);
              totalEvidenceGathered++;
            }
          }

          // V2.1 FIX: Never inflate confidence with artificial Math.max(0.85, ...) floor!
          const boundedReuseConf = Math.round(
            Math.max(0, Math.min(0.98, Number(matched.aiConfidence ?? 0))) * 100
          ) / 100;

          await prisma.claim.update({
            where: { id: c.id },
            data: {
              matchedClaimId: matched.id,
              similarityScore: similarityResult.similarityScore,
              aiVerdict: matched.finalVerdict || matched.aiVerdict,
              aiConfidence: boundedReuseConf,
              usedEvidenceIds: clonedEvidenceIds,
              aiReasoning: `Provisional match: Similar claim already verified by human fact-checker #${matched.id.slice(0, 8)} ("${matched.text}", Official Verdict: ${matched.finalVerdict}) with ${Math.round(similarityResult.similarityScore * 100)}% similarity (Recirculated ${recurrence}x). Requires human confirmation before publication.`,
            },
          });

          await prisma.duplicateClaim.upsert({
            where: {
              originalSubmissionId_canonicalClaimId: {
                originalSubmissionId: submissionId,
                canonicalClaimId: matched.id,
              },
            },
            update: {
              similarityScore: similarityResult.similarityScore,
              matchType: similarityResult.similarityScore >= 0.8 ? "HIGH_CONFIDENCE" : "POSSIBLE",
              status: similarityResult.similarityScore >= 0.8 ? "CONFIRMED_DUPLICATE" : "PENDING_CONFIRMATION",
            },
            create: {
              originalSubmissionId: submissionId,
              canonicalClaimId: matched.id,
              similarityScore: similarityResult.similarityScore,
              matchType: similarityResult.similarityScore >= 0.8 ? "HIGH_CONFIDENCE" : "POSSIBLE",
              matchReason: `Pipeline semantic & proposition match (${Math.round(similarityResult.similarityScore * 100)}% similarity).`,
              status: similarityResult.similarityScore >= 0.8 ? "CONFIRMED_DUPLICATE" : "PENDING_CONFIRMATION",
            },
          });
        }
      }
    } catch (dupErr) {
      console.warn(`[Pipeline][trace=${traceId}] Duplicate detection skipped:`, dupErr);
    }
  }

  // STEP 4: EVIDENCE DISCOVERY, SAFE RETRIEVAL & V2 8-CONCEPT ASSESSMENT
  const step4Run = await prisma.pipelineRun.create({
    data: {
      submissionId,
      step: "EVIDENCE_GATHERING",
      attempt,
      status: "RUNNING",
      startedAt: new Date(),
    },
  });

  const evidenceFunnel = {
    discovered: 0,
    retrieved: 0,
    relevant: 0,
    supporting: 0,
    contradicting: 0,
    irrelevant: 0,
    unavailable: 0,
  };

  try {
    const claims = await prisma.claim.findMany({
      where: { submissionId },
    });

    const checkableClaims = claims.filter((claim) => claim.checkable && !claim.matchedClaimId);

    await mapWithConcurrency(checkableClaims, 6, async (claim) => {
      const urlMatch = claim.text.match(
        /https?:\/\/[^\s]+|[a-zA-Z0-9.-]+\.(?:com|org|in|gov\.in|net|edu)/i
      );
      const targetDomain = submission.url || (urlMatch ? urlMatch[0] : null);
      const v2ClaimCtx = claimExtractionContextMap.get(claim.id) || {};

      const discoveryOpts = {
        entities: v2ClaimCtx.entities || [],
        dates: v2ClaimCtx.dates || [],
        locations: v2ClaimCtx.locations || [],
      };
      const providerPromises = [
        searchFactCheckDatabase(claim.text, { languageCode: "en", ...discoveryOpts }),
        searchOfficialEci(claim.text, discoveryOpts),
        searchOfficialPib(claim.text, discoveryOpts),
        searchWeb(claim.text, {
          multiQuery: true,
          ...discoveryOpts,
        }),
      ];
      if (targetDomain) {
        providerPromises.push(analyzeDomainCredibility(targetDomain).then((res) => [res.evidence]));
      }

      const settled = await Promise.allSettled(providerPromises);
      const collected = [];

      for (const outcome of settled) {
        if (outcome.status === "fulfilled" && Array.isArray(outcome.value)) {
          collected.push(...outcome.value);
        }
      }

      const seenUrls = new Set();
      const deduped = [];
      for (const item of collected) {
        const key = item.url ? item.url.trim().toLowerCase() : `${item.sourceName}:${item.title}`;
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        deduped.push(item);
      }

      // Full V2 Assessment: relevance, entailment, cluster/syndication independence, authority, temporal/jurisdiction matching
      const assessedItems = assessEvidenceSetForClaim(
        { text: claim.text, entities: v2ClaimCtx.entities || [] },
        deduped
      );

      for (const a of assessedItems) {
        evidenceFunnel.discovered++;
        if (a.retrievalStatus === "RETRIEVED" || a.retrievalStatus === "MOCK_VERIFIED") {
          evidenceFunnel.retrieved++;
        } else {
          evidenceFunnel.unavailable++;
        }
        if (a.relevanceStatus !== "IRRELEVANT" && a.assessedStance !== "IRRELEVANT" && a.assessedStance !== "UNAVAILABLE") {
          evidenceFunnel.relevant++;
        } else if (a.assessedStance === "IRRELEVANT") {
          evidenceFunnel.irrelevant++;
        }
        if (a.assessedStance === "SUPPORTS") evidenceFunnel.supporting++;
        if (a.assessedStance === "CONTRADICTS") evidenceFunnel.contradicting++;
      }

      const evidenceRecords = assessedItems.map((item) => ({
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
        stance: item.dbStance || "NEUTRAL",
        retrievedAt: item.retrievedAt ? new Date(item.retrievedAt) : new Date(),
        publicationTimestamp: item.publicationTimestamp ? new Date(item.publicationTimestamp) : null,
        contentHash: item.contentHash || null,
        retrievalStatus: item.retrievalStatus || "DISCOVERED_UNRETRIEVED",
        retrievalMethod: item.retrievalMethod || null,
        httpStatus: item.httpStatus ?? null,
        contentType: item.contentType || null,
        sourceAuthority: item.sourceAuthority || "UNKNOWN",
        relevanceScore: item.relevanceScore ?? null,
        isIndependent: item.isIndependent ?? true,
        rawJson: {
          ...(item.rawJson && typeof item.rawJson === "object" ? item.rawJson : {}),
          v2Assessment: item.v2Assessment || null,
        },
      }));

      if (evidenceRecords.length > 0) {
        await prisma.evidence.createMany({ data: evidenceRecords });
        totalEvidenceGathered += evidenceRecords.length;
      }
    });

    await prisma.pipelineRun.update({
      where: { id: step4Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "SYSTEM",
        event: "PIPELINE_EVIDENCE_GATHERED",
        entity: "Submission",
        entityId: submissionId,
        metadata: {
          traceId,
          totalEvidenceGathered,
          evidenceFunnel,
          claimsCount: claims.length,
          attempt,
        },
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step4Run.id, errorMsg, traceId);
    return {
      success: false,
      submissionId,
      traceId,
      claimsCount: 0,
      status: "FAILED",
      errors: [redactPipelineLogError(errorMsg)],
    };
  }

  // STEP 5: AUTHORITATIVE DETERMINISTIC ARBITRATION + EXPLAINABLE AI REASONING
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

  let llmDegradedCount = 0;

  try {
    const claimsWithEvidence = await prisma.claim.findMany({
      where: { submissionId },
      include: { evidence: true },
    });

    const imageAnalysis = await prisma.imageAnalysis.findUnique({
      where: { submissionId },
    });
    const imageFlags = imageAnalysis?.flags || [];

    const claimsToJudge = claimsWithEvidence.filter((claim) => !claim.matchedClaimId);

    await mapWithConcurrency(claimsToJudge, 5, async (claim) => {
      const v2ClaimCtx = claimExtractionContextMap.get(claim.id) || {};
      let llmData = null;
      let llmFailureReason = null;

      if (claim.checkable && claim.evidence.length > 0) {
        try {
          const prompt = buildClaimJudgementPrompt({
            claimText: claim.text,
            originalText: claim.originalText,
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
                entities: v2ClaimCtx.entities || [],
                checkable: claim.checkable,
                language: claim.language,
                evidence: claim.evidence,
                imageFlags,
              }),
          });
          llmData = llmResult.data;
        } catch (llmErr) {
          llmDegradedCount++;
          llmFailureReason = redactPipelineLogError(llmErr instanceof Error ? llmErr.message : String(llmErr));
        }
      }

      const reconciled = reconcileJudgementWithDeterministicScoring({
        llmJudgement: llmData,
        storedEvidence: claim.evidence,
        checkable: claim.checkable,
        imageFlags,
        claimText: claim.text,
        entities: v2ClaimCtx.entities || [],
        translationStatus: translationMeta.translationStatus,
        translationFailed: translationMeta.translationFailed,
        requiresTranslationReview: translationMeta.requiresTranslationReview,
      });

      const finalArbitratedVerdict =
        llmFailureReason && reconciled.verdict !== "CONTRADICTED" && reconciled.verdict !== "SUPPORTED"
          ? "UNVERIFIED"
          : reconciled.verdict;

      const mergedLimitations = Array.from(
        new Set([
          ...(reconciled.limitations || []),
          ...(translationMeta.translationLimitations || []),
          ...(llmFailureReason
            ? [`AI adjudicator unavailable (${llmFailureReason.slice(0, 120)}); deterministic arbitration applied.`]
            : []),
          ...(translationMeta.requiresTranslationReview
            ? ["Non-English content routed to human review in English-only mode."]
            : []),
        ])
      );

      await prisma.claim.update({
        where: { id: claim.id },
        data: {
          aiVerdict: finalArbitratedVerdict,
          aiConfidence: reconciled.confidence,
          aiReasoning: llmFailureReason
            ? `${reconciled.reasoning} (Note: AI explainer unavailable; deterministic evidence arbitration only.)`
            : reconciled.reasoning,
          usedEvidenceIds: reconciled.usedEvidenceIds,
        },
      });

      await prisma.auditLog
        .create({
          data: {
            actorType: "SYSTEM",
            event: "CLAIM_V2_ASSESSMENT",
            entity: "Claim",
            entityId: claim.id,
            metadata: {
              traceId,
              submissionId,
              ...v2ClaimCtx,
              arbitrationCategory: reconciled.arbitrationCategory,
              confidenceMeta: reconciled.confidenceMeta || null,
              conflicts: reconciled.conflicts || null,
              limitations: mergedLimitations,
              rejectedEvidenceIds: reconciled.rejectedEvidenceIds || [],
              evidenceFunnel,
            },
          },
        })
        .catch(() => {});
    });

    await prisma.pipelineRun.update({
      where: { id: step5Run.id },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        promptVersion: JUDGEMENT_PROMPT_VERSION,
        error: llmDegradedCount > 0 ? `AI explainer unavailable for ${llmDegradedCount} claim(s)` : null,
      },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    await failStageAndSubmission(submissionId, step5Run.id, errorMsg, traceId);
    return {
      success: false,
      submissionId,
      traceId,
      claimsCount: 0,
      status: "FAILED",
      errors: [redactPipelineLogError(errorMsg)],
    };
  }

  // Lease fencing guard before mutating final submission status
  if (!(await hasActiveJobLease(options))) {
    return {
      success: false,
      leaseLost: true,
      submissionId,
      traceId,
      status: "LEASE_LOST",
      errors: ["Worker lease ownership expired before completion."],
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

  const pipelineOutcome =
    llmDegradedCount > 0 || translationMeta.translationFailed
      ? "PARTIAL_OR_DEGRADED"
      : summary.summaryVerdict === "UNVERIFIED"
      ? "COMPLETED_UNVERIFIED"
      : "COMPLETED_GROUNDED";

  const durationMs = Date.now() - startTime;
  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      event: "PIPELINE_JUDGEMENT_COMPLETED",
      entity: "Submission",
      entityId: submissionId,
      metadata: {
        traceId,
        attempt,
        claimsCount: allFinalClaims.length,
        summaryVerdict: summary.summaryVerdict,
        overallConfidence: summary.overallConfidence,
        summaryText: summary.summaryText,
        verdictCounts: summary.verdictCounts,
        evidenceFunnel,
        pipelineOutcome,
        promptVersion: JUDGEMENT_PROMPT_VERSION,
        durationMs,
        finalStatus: updatedSubmission.status,
      },
    },
  });

  return {
    success: true,
    verified: summary.summaryVerdict === "SUPPORTED" || summary.summaryVerdict === "CONTRADICTED",
    pipelineOutcome,
    submissionId,
    traceId,
    claimsCount: allFinalClaims.length,
    evidenceCount: totalEvidenceGathered,
    evidenceFunnel,
    summaryVerdict: summary.summaryVerdict,
    overallConfidence: summary.overallConfidence,
    status: updatedSubmission.status,
  };
}

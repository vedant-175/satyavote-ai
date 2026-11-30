import { prisma } from "../../db/prisma";
import { computePerceptualHash } from "./perceptual-hash";
import { extractAndSanitizeExif } from "./exif";
import { searchReverseImage } from "./reverse-search";
import { detectAiGeneratedImage } from "./ai-detector";
import { extractTextFromImage } from "./ocr";
import { extractYears } from "../../evidence/assess";
import { classifyElectionRelevanceDeterministic } from "../../domain/election-scope";

/**
 * Evaluates whether a recycled/historical image has a demonstrated context or date
 * contradiction against the submitted caption / OCR text (a recycled photo alone is not
 * automatically misinformation).
 */
export function evaluateImageAttributionContext({
  userProvidedHint = "",
  ocrText = "",
  reverseSearch = {},
  exif = {},
}) {
  const combinedCaption = `${userProvidedHint || ""} ${ocrText || ""}`.trim();
  const claimedYears = extractYears(combinedCaption);
  const earliestYear = reverseSearch?.earliestAppearanceDate
    ? Number(String(reverseSearch.earliestAppearanceDate).slice(0, 4))
    : null;
  const exifYear = exif?.captureDate
    ? Number(String(exif.captureDate).slice(0, 4))
    : null;

  const assertsCurrentTiming = /\b(today|yesterday|just now|breaking|happening now|current election|202[4-9]|this morning|tonight)\b/i.test(
    combinedCaption
  );

  const reverseMatchesText = (reverseSearch?.matches || [])
    .map((m) => `${m.title || ""} ${m.contextSnippet || ""}`)
    .join(" ");

  const explicitlyMatchedOlderYear =
    earliestYear && claimedYears.includes(String(earliestYear));

  const contradictsClaimedYear = Boolean(
    earliestYear &&
      claimedYears.some((y) => Number(y) - earliestYear >= 2)
  );
  const exifContradictsClaimedYear = Boolean(
    exifYear && claimedYears.some((y) => Number(y) - exifYear >= 2)
  );

  const reverseContextDebunked = /\b(debunk|falsely linked|out of context|unrelated old photo)\b/i.test(
    reverseMatchesText
  );

  const attributionContradicted = Boolean(
    contradictsClaimedYear ||
      exifContradictsClaimedYear ||
      (reverseSearch?.isRecycledMedia &&
        !explicitlyMatchedOlderYear &&
        (assertsCurrentTiming || reverseContextDebunked))
  );

  return {
    attributionContradicted,
    claimedYears,
    earliestYear,
    exifYear,
    reason: attributionContradicted
      ? "Submitted caption/event context contradicts the image's documented historical origin or capture timeline."
      : reverseSearch?.isRecycledMedia || exif?.isOlderThanEvent
      ? "Historical/older image origin detected without confirmed context or attribution contradiction; human review should verify the shared caption."
      : "No historical image attribution conflict detected.",
  };
}

/**
 * Executes the forensic image verification pipeline separating:
 * 1. Image deduplication (pHash)
 * 2. Sanitized metadata analysis (missing EXIF is normal on stripped web images, not proof of tampering)
 * 3. Reverse image provenance & historical origin
 * 4. Probabilistic synthetic-generation estimate (never standalone proof of falsehood)
 * 5. Vision/OCR transcription
 * 6. Image-caption context attribution assessment
 */
export async function analyzeImageSubmission(
  imageBufferOrBase64,
  userProvidedHint,
  currentSubmissionId,
  options = {}
) {
  const flags = [];

  // 1. Perceptual Hashing & Duplicate Detection
  const perceptualHash = computePerceptualHash(imageBufferOrBase64);

  let isDuplicate = false;
  let duplicateSubmissionId = null;

  try {
    const existing = await prisma.imageAnalysis.findFirst({
      where: {
        perceptualHash,
        ...(currentSubmissionId ? { submissionId: { not: currentSubmissionId } } : {}),
      },
      select: {
        submissionId: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    if (existing) {
      isDuplicate = true;
      duplicateSubmissionId = existing.submissionId;
      flags.push(
        `Duplicate Image Detected: Previously submitted for verification on ${existing.createdAt.toLocaleDateString()}.`
      );
    }
  } catch (err) {
    console.warn("[Image Analysis] Failed to query duplicate hashes:", err);
  }

  // 2. EXIF Extraction & Privacy Sanitization (absence of EXIF is NOT an integrity penalty)
  const exif = extractAndSanitizeExif(imageBufferOrBase64);

  if (exif.isOlderThanEvent && exif.captureDate) {
    flags.push(`EXIF Advisory: Image appears older than the claimed event (EXIF timestamp is ${exif.captureDate}; context check required).`);
  }

  if (exif.software) {
    flags.push(`Image metadata indicates processing with software: ${exif.software}.`);
  }

  // 3. Reverse Image Search & Historical Corroboration
  const reverseSearch = await searchReverseImage(
    options.signedImageUrl || imageBufferOrBase64
  );

  // 4. AI Generation Likelihood Assessment (probabilistic estimate only)
  const aiGeneration = await detectAiGeneratedImage(imageBufferOrBase64, exif.software);

  if (aiGeneration.isLikelyAiGenerated) {
    flags.push(
      `ESTIMATE: High likelihood of AI / synthetic media generation (${Math.round(aiGeneration.score * 100)}%); requires human forensic verification.`
    );
  } else if (aiGeneration.confidenceTier === "MODERATE") {
    flags.push(
      `ESTIMATE: Inconclusive synthetic media markers (${Math.round(aiGeneration.score * 100)}%).`
    );
  }

  // 5. OCR Text Transcription & Multimodal Vision Election-Scope Check
  const ocr = await extractTextFromImage(imageBufferOrBase64, userProvidedHint, {
    mimeType: options.mimeType,
  });

  if (!ocr.text || ocr.text.trim().length === 0) {
    flags.push("No legible text identified in the visual asset.");
  }

  const hintDet = classifyElectionRelevanceDeterministic(userProvidedHint || "");
  const ocrDet = classifyElectionRelevanceDeterministic(ocr.visibleImageText || ocr.text || "");
  const visualDet = classifyElectionRelevanceDeterministic(ocr.visualDescription || "");

  let isElectionRelated = true;
  let scopeReason = "Image is within election-verification scope.";

  if (ocr.visionScope && ocr.visionScope.source === "GEMINI_VISION") {
    // Live Gemini Vision inspected actual pixels + visible text
    isElectionRelated = Boolean(ocr.visionScope.isElectionRelated || ocrDet.isElectionRelated || visualDet.isElectionRelated);
    if (!isElectionRelated) {
      scopeReason =
        ocr.visionScope.reason ||
        `Uploaded image (${ocr.visualDescription || "visual media"}) is not related to elections or civic voting.`;
    }
  } else if (ocr.visionScope && ocr.visionScope.isElectionRelated === false) {
    isElectionRelated = Boolean(ocrDet.isElectionRelated || hintDet.isElectionRelated);
    if (!isElectionRelated) {
      scopeReason = ocr.visionScope.reason || "Image is not related to elections or civic voting.";
    }
  } else if (!ocrDet.isElectionRelated && !hintDet.isElectionRelated && !visualDet.isElectionRelated) {
    isElectionRelated = false;
    scopeReason = ocrDet.hasReadableWords
      ? ocrDet.reason
      : "No election-related text or visual content found in the image.";
  }

  if (!isElectionRelated) {
    flags.push(`Rejected (Out of Scope): ${scopeReason}`);
  }

  // 6. Distinguish old/recycled photo from demonstrated misattribution
  const attributionContext = evaluateImageAttributionContext({
    userProvidedHint,
    ocrText: ocr.text,
    reverseSearch,
    exif,
  });

  if (reverseSearch.isRecycledMedia && reverseSearch.earliestAppearanceDate) {
    if (attributionContext.attributionContradicted) {
      flags.push(
        `Recycled Media Misattribution: Earliest known online appearance was in ${reverseSearch.earliestAppearanceDate.slice(0, 4)}, contradicting the claimed current event context.`
      );
    } else {
      flags.push(
        `Historical Image Advisory: Earliest known online appearance was in ${reverseSearch.earliestAppearanceDate.slice(0, 4)} (requires caption context check; not automatically misinformation).`
      );
    }
  } else if (exif.isOlderThanEvent && attributionContext.attributionContradicted) {
    flags.push(
      `Temporal Attribution Mismatch: EXIF capture date (${exif.captureDate}) contradicts claimed election timeframe.`
    );
  }

  return {
    perceptualHash,
    isDuplicate,
    duplicateSubmissionId,
    exif,
    reverseSearch,
    aiGeneration,
    ocr,
    isElectionRelated,
    scopeReason,
    attributionContext,
    flags,
  };
}

import { z } from "zod";
import { analyzeLanguageProfile } from "../integrations/translate";

export const EVIDENCE_STANCES = [
  "SUPPORTS",
  "CONTRADICTS",
  "NEUTRAL",
  "INSUFFICIENT",
  "IRRELEVANT",
  "UNAVAILABLE",
];

export const RETRIEVAL_STATUSES = [
  "RETRIEVED",
  "MOCK_VERIFIED",
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "LEGACY_UNVERIFIED",
  "DOMAIN_PROFILE",
];

export const EXTRACTION_STATUSES = [
  "EXTRACTED",
  "PARTIAL",
  "EMPTY",
  "FAILED",
  "UNAVAILABLE",
];

export const RELEVANCE_STATUSES = [
  "HIGHLY_RELEVANT",
  "RELEVANT",
  "PARTIALLY_RELEVANT",
  "IRRELEVANT",
  "UNASSESSED",
];

export const ENTAILMENT_STATUSES = [
  "SUPPORTS",
  "CONTRADICTS",
  "NEUTRAL",
  "INSUFFICIENT",
  "IRRELEVANT",
  "UNAVAILABLE",
];

export const CLAIM_TYPES = [
  "FACTUAL",
  "PROCEDURAL",
  "OPINION",
  "PREDICTION",
  "SLOGAN",
  "QUESTION",
  "SATIRE",
  "INCOMPLETE",
  "AMBIGUOUS",
  "UNVERIFIABLE",
];

export const VERDICT_VALUES = [
  "SUPPORTED",
  "CONTRADICTED",
  "MISLEADING",
  "UNVERIFIED",
  "NOT_CHECKABLE",
];

/**
 * Zod schema for verifying incoming user submissions.
 */
export const submissionInputSchema = z
  .object({
    type: z.enum(["LINK", "TEXT", "IMAGE"], {
      message: "Submission type must be LINK, TEXT, or IMAGE.",
    }),
    rawText: z
      .string()
      .max(15000, "Submission text cannot exceed 15,000 characters.")
      .optional()
      .nullable(),
    url: z
      .string()
      .url("Invalid URL format.")
      .max(2048, "URL is too long.")
      .optional()
      .nullable(),
    imageUrl: z
      .string()
      .max(10000000, "Image payload exceeds maximum allowed size.")
      .optional()
      .nullable(),
    language: z
      .enum(["en"], {
        message: "Only English ('en') submissions are currently supported.",
      })
      .default("en")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "LINK") {
      if (!data.url || data.url.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "URL is required for LINK submissions.",
          path: ["url"],
        });
      }
    } else if (data.type === "TEXT") {
      if (!data.rawText || data.rawText.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Text content must be at least 5 characters.",
          path: ["rawText"],
        });
      } else {
        const langProfile = analyzeLanguageProfile(data.rawText, data.language || "en");
        if (!langProfile.isEnglishOnly) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Only English text is supported. Please submit claims in English.",
            path: ["rawText"],
          });
        }
      }
    } else if (data.type === "IMAGE") {
      if (!data.imageUrl && (!data.rawText || data.rawText.trim().length === 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Either an image payload or image context text is required for IMAGE submissions.",
          path: ["imageUrl"],
        });
      } else if (data.rawText && data.rawText.trim().length > 0) {
        const langProfile = analyzeLanguageProfile(data.rawText, data.language || "en");
        if (!langProfile.isEnglishOnly) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Only English text is supported for image context notes.",
            path: ["rawText"],
          });
        }
      }
    }
  });

/**
 * Atomic Claim Extraction Output Schema (V2)
 */
export const extractedClaimSchema = z.object({
  text: z.string().min(5),
  originalText: z.string().optional().nullable(),
  checkable: z.boolean(),
  type: z.enum(CLAIM_TYPES).default("FACTUAL"),
  language: z.string().default("en"),
  entities: z.array(z.string()).default([]),
  subject: z.string().optional().nullable(),
  predicate: z.string().optional().nullable(),
  object: z.string().optional().nullable(),
  timeContext: z.string().optional().nullable(),
  placeContext: z.string().optional().nullable(),
  jurisdiction: z.string().optional().nullable(),
  dates: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  organizations: z.array(z.string()).default([]),
  quantities: z.array(z.string()).default([]),
  ambiguityReason: z.string().optional().nullable(),
  unverifiableReason: z.string().optional().nullable(),
});

export const claimExtractionResultSchema = z.object({
  claims: z.array(extractedClaimSchema),
  extractedContext: z.string().optional(),
  extractionQuality: z
    .object({
      isValid: z.boolean().default(true),
      reason: z.string().optional().nullable(),
      rejectedFragmentsCount: z.number().int().min(0).default(0),
    })
    .optional(),
});

export const evidenceAssessmentSchema = z.object({
  evidenceId: z.string().optional(),
  retrievalStatus: z.string(),
  extractionStatus: z.enum(EXTRACTION_STATUSES),
  relevanceStatus: z.enum(RELEVANCE_STATUSES),
  relevanceScore: z.number().min(0).max(1),
  entailmentStatus: z.enum(ENTAILMENT_STATUSES),
  entailmentConfidence: z.number().min(0).max(1),
  stance: z.enum(EVIDENCE_STANCES),
  sourceAuthority: z.string(),
  sourceIndependence: z.object({
    isIndependent: z.boolean(),
    clusterKey: z.string().optional().nullable(),
    reason: z.string().optional().nullable(),
  }),
  publicationDate: z.string().optional().nullable(),
  retrievalDate: z.string().optional().nullable(),
  jurisdictionMatch: z.boolean().nullable(),
  temporalMatch: z.boolean().nullable(),
  exactPassage: z.string().optional().nullable(),
  sourceUrl: z.string().optional().nullable(),
  contentHash: z.string().optional().nullable(),
  assessmentReason: z.string(),
  limitations: z.array(z.string()).default([]),
});

/**
 * Claim Judgement Output Schema
 */
export const claimJudgementResultSchema = z.object({
  verdict: z.enum(VERDICT_VALUES, {
    message: "Verdict must be SUPPORTED, CONTRADICTED, MISLEADING, UNVERIFIED, or NOT_CHECKABLE.",
  }),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().min(5, "Reasoning explanation must be provided."),
  usedEvidenceIds: z.array(z.string()).default([]),
  limitations: z.array(z.string()).default([]).optional(),
  evidenceAssessments: z
    .array(
      z.object({
        evidenceId: z.string(),
        stance: z.enum(EVIDENCE_STANCES).optional(),
        relevant: z.boolean().optional(),
        reason: z.string().optional(),
      })
    )
    .optional(),
});

export const claimVerdictSchema = z.object({
  claimId: z.string(),
  verdict: z.enum(VERDICT_VALUES),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
  evidenceIds: z.array(z.string()),
});

/**
 * Submission-level summary schema aggregating claim verdicts
 */
export const submissionSummarySchema = z.object({
  summaryVerdict: z.enum(VERDICT_VALUES),
  overallConfidence: z.number().min(0).max(1),
  summaryText: z.string(),
  totalClaimsCount: z.number(),
  checkableClaimsCount: z.number(),
  verdictCounts: z.record(z.string(), z.number()),
});

-- Rollback script for 202611300001_production_integrity_hardening
-- WARNING: Dropping columns removes newly collected provenance, job queue, and storage metadata.
-- Only execute during controlled emergency rollback.

DROP TABLE IF EXISTS "RateLimitBucket";
DROP TABLE IF EXISTS "PipelineJob";
DROP TYPE IF EXISTS "PipelineJobStatus";

DROP INDEX IF EXISTS "PipelineRun_submissionId_step_attempt_key";
ALTER TABLE "PipelineRun" DROP COLUMN IF EXISTS "attempt";

ALTER TABLE "ReviewAction"
  DROP COLUMN IF EXISTS "evidenceIds",
  DROP COLUMN IF EXISTS "submissionStatus";

DROP INDEX IF EXISTS "Evidence_retrievalStatus_idx";
ALTER TABLE "Evidence"
  DROP COLUMN IF EXISTS "originalUrl",
  DROP COLUMN IF EXISTS "canonicalUrl",
  DROP COLUMN IF EXISTS "actualHostname",
  DROP COLUMN IF EXISTS "publisher",
  DROP COLUMN IF EXISTS "sourceCategory",
  DROP COLUMN IF EXISTS "exactPassage",
  DROP COLUMN IF EXISTS "publicationTimestamp",
  DROP COLUMN IF EXISTS "contentHash",
  DROP COLUMN IF EXISTS "retrievalStatus",
  DROP COLUMN IF EXISTS "retrievalMethod",
  DROP COLUMN IF EXISTS "httpStatus",
  DROP COLUMN IF EXISTS "contentType",
  DROP COLUMN IF EXISTS "sourceAuthority",
  DROP COLUMN IF EXISTS "relevanceScore",
  DROP COLUMN IF EXISTS "isIndependent",
  DROP COLUMN IF EXISTS "reusedFromClaimId";

DROP INDEX IF EXISTS "Claim_isDemo_idx";
ALTER TABLE "Claim"
  DROP COLUMN IF EXISTS "embeddingModel",
  DROP COLUMN IF EXISTS "embeddingDim",
  DROP COLUMN IF EXISTS "usedEvidenceIds",
  DROP COLUMN IF EXISTS "version",
  DROP COLUMN IF EXISTS "isDemo";

DROP INDEX IF EXISTS "Submission_isDemo_idx";
ALTER TABLE "Submission"
  DROP COLUMN IF EXISTS "imageStorageKey",
  DROP COLUMN IF EXISTS "imageMimeType",
  DROP COLUMN IF EXISTS "imageSizeBytes",
  DROP COLUMN IF EXISTS "isDemo";

ALTER TABLE "User"
  DROP COLUMN IF EXISTS "tokenVersion";

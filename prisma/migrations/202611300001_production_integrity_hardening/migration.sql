-- Additive, non-destructive migration for SatyaVote AI production integrity hardening
-- Preserves all existing User, Submission, Claim, Evidence, AuditLog, and ImageAnalysis rows.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PipelineJobStatus') THEN
    CREATE TYPE "PipelineJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'DEAD_LETTER');
  END IF;
END $$;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "Submission"
  ADD COLUMN IF NOT EXISTS "imageStorageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "imageMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "imageSizeBytes" INTEGER,
  ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Submission_isDemo_idx" ON "Submission"("isDemo");

ALTER TABLE "Claim"
  ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT,
  ADD COLUMN IF NOT EXISTS "embeddingDim" INTEGER,
  ADD COLUMN IF NOT EXISTS "usedEvidenceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Claim_isDemo_idx" ON "Claim"("isDemo");

ALTER TABLE "Evidence"
  ADD COLUMN IF NOT EXISTS "originalUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "canonicalUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "actualHostname" TEXT,
  ADD COLUMN IF NOT EXISTS "publisher" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceCategory" TEXT,
  ADD COLUMN IF NOT EXISTS "exactPassage" TEXT,
  ADD COLUMN IF NOT EXISTS "publicationTimestamp" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "contentHash" TEXT,
  ADD COLUMN IF NOT EXISTS "retrievalStatus" TEXT NOT NULL DEFAULT 'LEGACY_UNVERIFIED',
  ADD COLUMN IF NOT EXISTS "retrievalMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "httpStatus" INTEGER,
  ADD COLUMN IF NOT EXISTS "contentType" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceAuthority" TEXT,
  ADD COLUMN IF NOT EXISTS "relevanceScore" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "isIndependent" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "reusedFromClaimId" TEXT;

CREATE INDEX IF NOT EXISTS "Evidence_retrievalStatus_idx" ON "Evidence"("retrievalStatus");

ALTER TABLE "ReviewAction"
  ADD COLUMN IF NOT EXISTS "evidenceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "submissionStatus" TEXT;

ALTER TABLE "PipelineRun"
  ADD COLUMN IF NOT EXISTS "attempt" INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS "PipelineRun_submissionId_step_attempt_key"
  ON "PipelineRun"("submissionId", "step", "attempt");

CREATE TABLE IF NOT EXISTS "PipelineJob" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" "PipelineJobStatus" NOT NULL DEFAULT 'PENDING',
  "provider" TEXT NOT NULL DEFAULT 'POSTGRES_QUEUE',
  "externalEventId" TEXT,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3),
  "lockOwner" TEXT,
  "lastError" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PipelineJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PipelineJob_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "PipelineJob_idempotencyKey_key" ON "PipelineJob"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "PipelineJob_submissionId_idx" ON "PipelineJob"("submissionId");
CREATE INDEX IF NOT EXISTS "PipelineJob_status_nextRunAt_idx" ON "PipelineJob"("status", "nextRunAt");

CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt");

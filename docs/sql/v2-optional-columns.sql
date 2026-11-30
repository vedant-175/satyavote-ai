-- Optional Future Indexed Column Expansion for Verification Engine V2
-- Currently all V2 fields are persisted safely inside Evidence.rawJson.v2Assessment,
-- Evidence.relevanceScore, Evidence.isIndependent, and AuditLog metadata without
-- requiring unapproved schema changes on live databases.

ALTER TABLE "Claim"
  ADD COLUMN IF NOT EXISTS "claimType" TEXT DEFAULT 'FACTUAL',
  ADD COLUMN IF NOT EXISTS "entities" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "structuredContextJson" JSONB;

ALTER TABLE "Evidence"
  ADD COLUMN IF NOT EXISTS "extractionStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "relevanceStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "entailmentStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "entailmentConfidence" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "assessedStance" TEXT,
  ADD COLUMN IF NOT EXISTS "jurisdictionMatch" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "temporalMatch" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "assessmentReason" TEXT,
  ADD COLUMN IF NOT EXISTS "limitations" TEXT[] DEFAULT ARRAY[]::TEXT[];

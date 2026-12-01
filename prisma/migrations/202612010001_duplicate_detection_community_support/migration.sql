-- Additive, non-destructive migration for Duplicate Claim Detection & Community +1 Support
-- Preserves all existing User, Submission, Claim, Evidence, ReviewAction, and AuditLog records.

CREATE TABLE IF NOT EXISTS "DuplicateClaim" (
  "id" TEXT NOT NULL,
  "originalSubmissionId" TEXT NOT NULL,
  "canonicalClaimId" TEXT NOT NULL,
  "similarityScore" DOUBLE PRECISION NOT NULL,
  "matchType" TEXT NOT NULL,
  "matchReason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DuplicateClaim_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DuplicateClaim_originalSubmissionId_fkey" FOREIGN KEY ("originalSubmissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DuplicateClaim_canonicalClaimId_fkey" FOREIGN KEY ("canonicalClaimId") REFERENCES "Claim"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DuplicateClaim_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DuplicateClaim_originalSubmissionId_canonicalClaimId_key"
  ON "DuplicateClaim"("originalSubmissionId", "canonicalClaimId");

CREATE INDEX IF NOT EXISTS "DuplicateClaim_originalSubmissionId_idx" ON "DuplicateClaim"("originalSubmissionId");
CREATE INDEX IF NOT EXISTS "DuplicateClaim_canonicalClaimId_idx" ON "DuplicateClaim"("canonicalClaimId");
CREATE INDEX IF NOT EXISTS "DuplicateClaim_status_idx" ON "DuplicateClaim"("status");

CREATE TABLE IF NOT EXISTS "ClaimSupport" (
  "id" TEXT NOT NULL,
  "claimId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClaimSupport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClaimSupport_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "Claim"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ClaimSupport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClaimSupport_userId_claimId_key"
  ON "ClaimSupport"("userId", "claimId");

CREATE INDEX IF NOT EXISTS "ClaimSupport_claimId_idx" ON "ClaimSupport"("claimId");
CREATE INDEX IF NOT EXISTS "ClaimSupport_userId_idx" ON "ClaimSupport"("userId");
CREATE INDEX IF NOT EXISTS "ClaimSupport_createdAt_idx" ON "ClaimSupport"("createdAt");

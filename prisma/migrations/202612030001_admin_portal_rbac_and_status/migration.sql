-- Additive non-destructive migration for Admin Portal RBAC (ADMIN role) and Account Status (ACTIVE / SUSPENDED)
-- Preserves all existing User, Submission, Claim, Evidence, ReviewAction, PipelineJob, and AuditLog records.

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ADMIN';

DO $$
BEGIN
  CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE INDEX IF NOT EXISTS "User_status_idx" ON "User"("status");

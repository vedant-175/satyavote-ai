-- Non-destructive rollback for Admin Portal status column
-- Note: PostgreSQL does not support removing an enum value ('ADMIN') safely if rows reference it;
-- ensure any ADMIN accounts are reassigned before manual enum rebuild if needed.

DROP INDEX IF EXISTS "User_status_idx";
ALTER TABLE "User" DROP COLUMN IF EXISTS "status";
DROP TYPE IF EXISTS "AccountStatus";

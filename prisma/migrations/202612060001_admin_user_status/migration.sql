-- ADM-06: staff accounts are invited by email and stay PENDING (no access) until
-- they confirm. Existing profiles were created with email_confirm=true, so they
-- keep their access state and count as confirmed at creation time.
CREATE TYPE "AdminUserStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');

ALTER TABLE "AdminProfile"
  ADD COLUMN "status" "AdminUserStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "invitedAt" TIMESTAMP(3),
  ADD COLUMN "confirmedAt" TIMESTAMP(3);

UPDATE "AdminProfile"
SET "status" = CASE WHEN "active" THEN 'ACTIVE'::"AdminUserStatus" ELSE 'DISABLED'::"AdminUserStatus" END,
    "confirmedAt" = "createdAt";

ALTER TABLE "AdminProfile" DROP COLUMN "active";

CREATE INDEX "AdminProfile_status_createdAt_id_idx" ON "AdminProfile"("status", "createdAt", "id");
-- RLS remains backend-only. End-user permissions are enforced by the Edge API.

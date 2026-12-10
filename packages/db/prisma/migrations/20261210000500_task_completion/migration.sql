-- Additive: a one-off occurrence can be completed and undone. completedAt is
-- present exactly when the occurrence is completed.
ALTER TABLE "TaskOccurrence" ADD COLUMN "completedAt" TIMESTAMP(3);
ALTER TABLE "TaskOccurrence" DROP CONSTRAINT "TaskOccurrence_status_check";
ALTER TABLE "TaskOccurrence" ADD CONSTRAINT "TaskOccurrence_status_check" CHECK (
  ("status"='pending' AND "completedAt" IS NULL) OR ("status"='completed' AND "completedAt" IS NOT NULL)
);
CREATE INDEX "TaskOccurrence_userId_status_idx" ON "TaskOccurrence"("userId","status");

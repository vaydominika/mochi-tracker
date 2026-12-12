-- Additive: points and levels for finished tasks. Everyone starts at level 1
-- with no points; past completions are not counted back.
ALTER TABLE "TaskOccurrence" ADD COLUMN "points" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "UserSettings" ADD COLUMN "points" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "UserSettings" ADD COLUMN "showLevel" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "TaskOccurrence" ADD CONSTRAINT "TaskOccurrence_points_check" CHECK ("points" >= 0);
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_points_check" CHECK ("points" >= 0);

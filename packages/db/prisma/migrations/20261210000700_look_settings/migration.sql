-- Additive: the mascot switch (PLT-06) and appearance choice (SYS-06) are
-- account settings. Existing rows keep Mochi visible and follow the system.
ALTER TABLE "UserSettings" ADD COLUMN "showMascot" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "UserSettings" ADD COLUMN "appearance" TEXT NOT NULL DEFAULT 'system';
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_appearance_check" CHECK ("appearance" IN ('system', 'light', 'dark'));

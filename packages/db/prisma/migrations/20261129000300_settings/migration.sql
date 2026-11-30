CREATE TABLE "UserSettings" (
    "userId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "weekStart" INTEGER NOT NULL DEFAULT 1,
    "dateFormat" TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
    "onboardingCompletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "UserSettings_weekStart_check" CHECK ("weekStart" IN (0, 1)),
    CONSTRAINT "UserSettings_dateFormat_check" CHECK ("dateFormat" IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
    CONSTRAINT "UserSettings_timezone_length_check" CHECK (length("timezone") BETWEEN 1 AND 100)
);

ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

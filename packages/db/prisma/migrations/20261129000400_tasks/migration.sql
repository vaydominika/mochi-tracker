CREATE TABLE "Category" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "color" TEXT NOT NULL, "icon" TEXT NOT NULL, "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "Category_name_check" CHECK (length(trim("name")) BETWEEN 1 AND 60),
  CONSTRAINT "Category_color_check" CHECK ("color" IN ('matcha','sakura','taro','sesame')),
  CONSTRAINT "Category_icon_check" CHECK ("icon" IN ('home','paw','heart','book','work','leaf')),
  CONSTRAINT "Category_version_check" CHECK ("version" > 0),
  CONSTRAINT "Category_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Category_id_userId_key" ON "Category"("id", "userId");
CREATE INDEX "Category_userId_idx" ON "Category"("userId");

CREATE TABLE "Task" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "title" TEXT NOT NULL, "notes" TEXT NOT NULL DEFAULT '',
  "priority" TEXT NOT NULL DEFAULT 'normal', "priorityRank" INTEGER NOT NULL DEFAULT 1, "categoryId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1, "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Task_title_check" CHECK (length(trim("title")) BETWEEN 1 AND 200),
  CONSTRAINT "Task_notes_check" CHECK (length("notes") <= 4000),
  CONSTRAINT "Task_priority_check" CHECK (("priority"='high' AND "priorityRank"=2) OR ("priority"='normal' AND "priorityRank"=1) OR ("priority"='low' AND "priorityRank"=0)),
  CONSTRAINT "Task_version_check" CHECK ("version" > 0),
  CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Task_categoryId_userId_fkey" FOREIGN KEY ("categoryId","userId") REFERENCES "Category"("id","userId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Task_id_userId_key" ON "Task"("id","userId");
CREATE INDEX "Task_userId_archivedAt_createdAt_idx" ON "Task"("userId","archivedAt","createdAt");

CREATE TABLE "TaskOccurrence" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "taskId" TEXT NOT NULL, "nominalKey" TEXT NOT NULL DEFAULT 'once',
  "dueDate" DATE, "dueTime" TEXT, "timezone" TEXT, "dueAt" TIMESTAMP(3), "status" TEXT NOT NULL DEFAULT 'pending',
  CONSTRAINT "TaskOccurrence_taskId_userId_fkey" FOREIGN KEY ("taskId","userId") REFERENCES "Task"("id","userId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TaskOccurrence_schedule_check" CHECK (
    ("dueDate" IS NULL AND "dueTime" IS NULL AND "timezone" IS NULL AND "dueAt" IS NULL) OR
    ("dueDate" IS NOT NULL AND "timezone" IS NOT NULL AND length("timezone") BETWEEN 1 AND 100 AND
      (("dueTime" IS NULL AND "dueAt" IS NULL) OR ("dueTime" IS NOT NULL AND "dueTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "dueAt" IS NOT NULL)))
  ),
  CONSTRAINT "TaskOccurrence_status_check" CHECK ("status"='pending')
);
CREATE UNIQUE INDEX "TaskOccurrence_taskId_nominalKey_key" ON "TaskOccurrence"("taskId","nominalKey");
CREATE INDEX "TaskOccurrence_userId_dueDate_idx" ON "TaskOccurrence"("userId","dueDate");

CREATE TABLE "TaskCommandReceipt" (
  "userId" TEXT NOT NULL, "commandId" TEXT NOT NULL, "kind" TEXT NOT NULL, "digest" TEXT NOT NULL, "resourceId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskCommandReceipt_pkey" PRIMARY KEY ("userId","commandId"),
  CONSTRAINT "TaskCommandReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

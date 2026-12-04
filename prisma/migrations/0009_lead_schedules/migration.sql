-- CreateTable
CREATE TABLE "LeadSchedule" (
    "id" TEXT NOT NULL,
    "industry" TEXT NOT NULL,
    "towns" TEXT[],
    "count" INTEGER NOT NULL DEFAULT 15,
    "weekday" INTEGER NOT NULL,
    "hour" INTEGER NOT NULL DEFAULT 9,
    "everyWeeks" INTEGER NOT NULL DEFAULT 1,
    "action" TEXT NOT NULL DEFAULT 'build',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "lastResult" JSONB,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadSchedule_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "LeadSearch" ADD COLUMN "scheduleId" TEXT;

-- AddForeignKey
ALTER TABLE "LeadSearch" ADD CONSTRAINT "LeadSearch_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "LeadSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

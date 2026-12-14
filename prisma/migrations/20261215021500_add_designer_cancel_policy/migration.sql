-- CreateEnum
CREATE TYPE "CancelPolicy" AS ENUM ('ALWAYS', 'BEFORE_DAYS', 'NO_REFUND', 'MANUAL');

-- AlterTable
ALTER TABLE "Designer" ADD COLUMN "cancelPolicy" "CancelPolicy" NOT NULL DEFAULT 'ALWAYS';
ALTER TABLE "Designer" ADD COLUMN "cancelBeforeDays" INTEGER;
ALTER TABLE "Designer" ADD COLUMN "cancelNotice" TEXT;

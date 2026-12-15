-- CreateTable
CREATE TABLE "JobWatermark" (
    "jobName" VARCHAR(64) NOT NULL,
    "watermark" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "JobWatermark_pkey" PRIMARY KEY ("jobName")
);

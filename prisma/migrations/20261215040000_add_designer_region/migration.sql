-- AlterTable
ALTER TABLE "Designer" ADD COLUMN "regionSido" TEXT;
ALTER TABLE "Designer" ADD COLUMN "regionSigungu" TEXT;

-- CreateIndex
CREATE INDEX "Designer_regionSido_regionSigungu_idx" ON "Designer"("regionSido", "regionSigungu");

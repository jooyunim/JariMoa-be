/*
  Warnings:

  - A unique constraint covering the columns `[id,designerId]` on the table `Service` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_serviceId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "Service_id_designerId_key" ON "Service"("id", "designerId");

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_serviceId_designerId_fkey" FOREIGN KEY ("serviceId", "designerId") REFERENCES "Service"("id", "designerId") ON DELETE RESTRICT ON UPDATE CASCADE;

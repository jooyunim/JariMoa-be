-- AlterTable
ALTER TABLE "Slot" ADD COLUMN "calendarBlockId" BIGINT;

-- AddForeignKey
ALTER TABLE "Slot" ADD CONSTRAINT "Slot_calendarBlockId_fkey" FOREIGN KEY ("calendarBlockId") REFERENCES "CalendarBlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;

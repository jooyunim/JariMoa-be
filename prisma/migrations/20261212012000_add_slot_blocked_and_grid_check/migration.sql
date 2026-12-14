-- AlterEnum
ALTER TYPE "SlotStatus" ADD VALUE 'BLOCKED';

-- AddCheckConstraint
ALTER TABLE "Slot"
ADD CONSTRAINT "slot_30min_grid_check"
CHECK (
  EXTRACT(MINUTE FROM ("startAt" AT TIME ZONE 'UTC')) IN (0, 30)
  AND EXTRACT(SECOND FROM ("startAt" AT TIME ZONE 'UTC')) = 0
  AND "endAt" = "startAt" + INTERVAL '30 minutes'
);

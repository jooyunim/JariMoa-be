import type { CalendarBlock, Prisma, ScheduleException, WeeklySchedule } from '@prisma/client';
import { AppError } from './error';
import {
  SLOT_HORIZON_DAYS,
  addKstDays,
  addMinutes,
  getKstWeekday,
  getKstYmd,
  kstWallToUtc,
  kstYmdToDateOnly,
  parseDateOnlyToKstYmd,
  startOfKstDay,
} from './kst';
import { timeDateToParts } from './time-of-day';

type BusinessWindow = { startAt: Date; endAt: Date };

type DesiredSlot = {
  startAt: Date;
  endAt: Date;
  calendarBlockId: bigint | null;
};

const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean =>
  aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();

const findCoveringBlockId = (
  slotStart: Date,
  slotEnd: Date,
  blocks: CalendarBlock[],
): bigint | null => {
  const hit = blocks.find((b) => overlaps(slotStart, slotEnd, b.startAt, b.endAt));
  return hit ? hit.id : null;
};

const windowFromTimes = (
  ymd: { year: number; month: number; day: number },
  start: Date,
  end: Date,
): BusinessWindow | null => {
  const startParts = timeDateToParts(start);
  const endParts = timeDateToParts(end);
  const startAt = kstWallToUtc(ymd.year, ymd.month, ymd.day, startParts.hour, startParts.minute);
  const endAt = kstWallToUtc(ymd.year, ymd.month, ymd.day, endParts.hour, endParts.minute);
  if (!(startAt.getTime() < endAt.getTime())) {
    return null;
  }
  return { startAt, endAt };
};

const getBusinessWindowsForDay = (
  dayStartKst: Date,
  weeklies: WeeklySchedule[],
  exceptions: ScheduleException[],
): BusinessWindow[] => {
  const ymd = getKstYmd(dayStartKst);
  const dateOnly = kstYmdToDateOnly(ymd.year, ymd.month, ymd.day);
  const dateKey = dateOnly.toISOString().slice(0, 10);

  const exception = exceptions.find((ex) => {
    const exYmd = parseDateOnlyToKstYmd(ex.date);
    const exKey = kstYmdToDateOnly(exYmd.year, exYmd.month, exYmd.day).toISOString().slice(0, 10);
    return exKey === dateKey;
  });

  if (exception) {
    if (exception.type === 'CLOSED') {
      return [];
    }
    if (exception.startTime == null || exception.endTime == null) {
      return [];
    }
    const win = windowFromTimes(ymd, exception.startTime, exception.endTime);
    return win ? [win] : [];
  }

  const weekday = getKstWeekday(dayStartKst);
  const weekly = weeklies.find((w) => w.weekday === weekday);
  if (!weekly) {
    return [];
  }
  const win = windowFromTimes(ymd, weekly.startTime, weekly.endTime);
  return win ? [win] : [];
};

const buildDesiredSlots = (
  rangeStart: Date,
  weeklies: WeeklySchedule[],
  exceptions: ScheduleException[],
  blocks: CalendarBlock[],
): DesiredSlot[] => {
  const desired: DesiredSlot[] = [];

  for (let offset = 0; offset < SLOT_HORIZON_DAYS; offset += 1) {
    const dayStart = addKstDays(rangeStart, offset);
    const windows = getBusinessWindowsForDay(dayStart, weeklies, exceptions);
    for (const win of windows) {
      for (
        let cursor = new Date(win.startAt);
        cursor.getTime() + 30 * 60 * 1000 <= win.endAt.getTime();
        cursor = addMinutes(cursor, 30)
      ) {
        const endAt = addMinutes(cursor, 30);
        desired.push({
          startAt: new Date(cursor),
          endAt,
          calendarBlockId: findCoveringBlockId(cursor, endAt, blocks),
        });
      }
    }
  }

  return desired;
};

const loadScheduleContext = async (
  tx: Prisma.TransactionClient,
  designerId: bigint,
  rangeStart: Date,
  rangeEndExclusive: Date,
) => {
  const rangeStartDateOnly = kstYmdToDateOnly(
    getKstYmd(rangeStart).year,
    getKstYmd(rangeStart).month,
    getKstYmd(rangeStart).day,
  );
  const lastDayStart = addKstDays(rangeStart, SLOT_HORIZON_DAYS - 1);
  const rangeEndDateOnly = kstYmdToDateOnly(
    getKstYmd(lastDayStart).year,
    getKstYmd(lastDayStart).month,
    getKstYmd(lastDayStart).day,
  );

  const [weeklies, exceptions, blocks] = await Promise.all([
    tx.weeklySchedule.findMany({ where: { designerId } }),
    tx.scheduleException.findMany({
      where: {
        designerId,
        date: { gte: rangeStartDateOnly, lte: rangeEndDateOnly },
      },
    }),
    tx.calendarBlock.findMany({
      where: {
        designerId,
        startAt: { lt: rangeEndExclusive },
        endAt: { gt: rangeStart },
      },
    }),
  ]);

  return { weeklies, exceptions, blocks };
};

/**
 * 스케줄 저장 후 58일 Slot 맞춤 (생성 / AVAILABLE 삭제 / 기존 RESERVED·BLOCKED 유지).
 * 스케줄 쓰기와 같은 트랜잭션에서 호출한다.
 */
const syncSlotsForDesigner = async (
  tx: Prisma.TransactionClient,
  designerId: bigint,
  now: Date = new Date(),
): Promise<void> => {
  const rangeStart = startOfKstDay(now);
  const rangeEndExclusive = addKstDays(rangeStart, SLOT_HORIZON_DAYS);

  const { weeklies, exceptions, blocks } = await loadScheduleContext(
    tx,
    designerId,
    rangeStart,
    rangeEndExclusive,
  );

  const desired = buildDesiredSlots(rangeStart, weeklies, exceptions, blocks);
  const desiredByStart = new Map(desired.map((s) => [s.startAt.getTime(), s]));

  const existing = await tx.slot.findMany({
    where: {
      designerId,
      startAt: { gte: rangeStart, lt: rangeEndExclusive },
    },
  });

  for (const slot of existing) {
    const key = slot.startAt.getTime();
    const want = desiredByStart.get(key);
    if (want) {
      desiredByStart.delete(key);
      continue;
    }

    if (slot.status !== 'AVAILABLE') {
      continue;
    }

    const deleted = await tx.slot.deleteMany({
      where: {
        id: slot.id,
        status: 'AVAILABLE',
        version: slot.version,
      },
    });

    if (deleted.count === 0) {
      const fresh = await tx.slot.findUnique({ where: { id: slot.id } });
      if (fresh?.status === 'AVAILABLE') {
        throw new AppError(
          '슬롯 동기화 중 충돌이 발생했습니다. 다시 시도해 주세요.',
          409,
          'RESERVATION_TIME_CONFLICT',
        );
      }
    }
  }

  const toCreate = [...desiredByStart.values()];
  if (toCreate.length === 0) {
    return;
  }

  await tx.slot.createMany({
    data: toCreate.map((s) => ({
      designerId,
      startAt: s.startAt,
      endAt: s.endAt,
      status: s.calendarBlockId ? ('BLOCKED' as const) : ('AVAILABLE' as const),
      calendarBlockId: s.calendarBlockId,
      version: 0,
    })),
    skipDuplicates: true,
  });
};

/**
 * 일일 배치: 없는 칸만 INSERT (상태 갱신·삭제 없음).
 */
const fillMissingSlotsForDesigner = async (
  tx: Prisma.TransactionClient,
  designerId: bigint,
  now: Date = new Date(),
): Promise<number> => {
  const rangeStart = startOfKstDay(now);
  const rangeEndExclusive = addKstDays(rangeStart, SLOT_HORIZON_DAYS);

  const { weeklies, exceptions, blocks } = await loadScheduleContext(
    tx,
    designerId,
    rangeStart,
    rangeEndExclusive,
  );

  const desired = buildDesiredSlots(rangeStart, weeklies, exceptions, blocks);
  if (desired.length === 0) {
    return 0;
  }

  const result = await tx.slot.createMany({
    data: desired.map((s) => ({
      designerId,
      startAt: s.startAt,
      endAt: s.endAt,
      status: s.calendarBlockId ? ('BLOCKED' as const) : ('AVAILABLE' as const),
      calendarBlockId: s.calendarBlockId,
      version: 0,
    })),
    skipDuplicates: true,
  });

  return result.count;
};

const isInstantInBusinessHours = async (
  tx: Prisma.TransactionClient,
  designerId: bigint,
  instant: Date,
): Promise<boolean> => {
  const dayStart = startOfKstDay(instant);
  const weeklies = await tx.weeklySchedule.findMany({ where: { designerId } });
  const ymd = getKstYmd(dayStart);
  const dateOnly = kstYmdToDateOnly(ymd.year, ymd.month, ymd.day);
  const exceptions = await tx.scheduleException.findMany({
    where: { designerId, date: dateOnly },
  });
  const windows = getBusinessWindowsForDay(dayStart, weeklies, exceptions);
  return windows.some(
    (w) => instant.getTime() >= w.startAt.getTime() && instant.getTime() < w.endAt.getTime(),
  );
};

export {
  syncSlotsForDesigner,
  fillMissingSlotsForDesigner,
  getBusinessWindowsForDay,
  isInstantInBusinessHours,
  overlaps,
};

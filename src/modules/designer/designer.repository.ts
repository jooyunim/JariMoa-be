import type {
  CalendarBlockType,
  DesignerStatus,
  Prisma,
  ScheduleExceptionType,
} from '@prisma/client';
import prisma from '../../lib/prisma';
import { isInstantInBusinessHours, syncSlotsForDesigner } from '../../lib/slot-sync';
import { assertHalfOpenRange, assertThirtyMinuteGrid } from '../../lib/slot-grid';
import { AppError } from '../../lib/error';
import { kstYmdToDateOnly } from '../../lib/kst';
import { publicDesignerWhere } from '../../lib/designer-visibility';
import { parseTimeOfDay, timePartsToDate } from '../../lib/time-of-day';
import { designerCursorSchema, parseWithZod, type DesignerCursor } from './designer.schema';
import { cancelUpcomingReservationsForDesigner } from '../reservation/reservation.repository';

const encodeCursor = (payload: DesignerCursor) =>
  Buffer.from(JSON.stringify(payload)).toString('base64');

const decodeCursor = (cursor: string): DesignerCursor => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
  } catch {
    parsed = null;
  }
  return parseWithZod(designerCursorSchema, parsed);
};

type DesignerListFilter = {
  q?: string;
  regionSido?: string;
  regionSigungu?: string;
};

const buildDesignerListWhere = (filter: DesignerListFilter): Prisma.DesignerWhereInput => ({
  ...publicDesignerWhere,
  ...(filter.q ? { nickname: { contains: filter.q, mode: 'insensitive' } } : {}),
  ...(filter.regionSido && { regionSido: filter.regionSido }),
  ...(filter.regionSigungu && { regionSigungu: filter.regionSigungu }),
});

type DesignerRegionFields = {
  regionSido: string | null;
  regionSigungu: string | null;
};

const findDesignerList = async (
  limit: number,
  cursor?: string,
  filter: DesignerListFilter = {},
) => {
  const take = limit + 1;
  const decoded = cursor ? decodeCursor(cursor) : null;
  const where = buildDesignerListWhere(filter);

  const [designers, totalCount] = await Promise.all([
    prisma.designer.findMany({
      take,
      ...(decoded && { cursor: { id: BigInt(decoded.id) }, skip: 1 }),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      where,
      include: {
        services: {
          where: { deletedAt: null },
          select: { price: true },
          orderBy: { price: 'asc' },
          take: 1,
        },
      },
    }),
    prisma.designer.count({ where }),
  ]);

  const hasNext = designers.length > limit;
  const page = hasNext ? designers.slice(0, limit) : designers;
  const last = page[page.length - 1];
  const nextCursor = hasNext
    ? encodeCursor({ id: String(last.id), createdAt: last.createdAt.toISOString() })
    : null;

  const data = page.map(({ services, ...designer }) => ({
    ...designer,
    minPrice: services[0]?.price ?? null,
  }));

  return { data, nextCursor, totalCount };
};

const findDesignerById = async (id: number) =>
  prisma.designer.findUnique({
    where: { id: BigInt(id) },
  });

/** 본인 관리용. `INACTIVE`여도 돌려준다. 삭제된 프로필은 null. */
const findOwnDesignerByUserId = async (userId: string) =>
  prisma.designer.findFirst({
    where: { userId, deletedAt: null },
  });

/** 고객 조회·예약용. 조건(`publicDesignerWhere`)에 맞지 않으면 null. */
const findPublicDesignerById = async (id: number) =>
  prisma.designer.findFirst({
    where: { id: BigInt(id), ...publicDesignerWhere },
  });

const createDesigner = async (userId: string, nickname: string, region?: DesignerRegionFields) => {
  const existing = await prisma.designer.findUnique({ where: { userId } });
  if (existing && !existing.deletedAt) {
    throw new AppError('이미 디자이너 프로필이 있습니다.', 409, 'DESIGNER_ALREADY_EXISTS');
  }

  if (existing?.deletedAt) {
    return prisma.designer.update({
      where: { userId },
      data: {
        nickname,
        deletedAt: null,
        ...(region && {
          regionSido: region.regionSido,
          regionSigungu: region.regionSigungu,
        }),
      },
    });
  }

  return prisma.designer.create({
    data: {
      nickname,
      userId,
      ...(region && {
        regionSido: region.regionSido,
        regionSigungu: region.regionSigungu,
      }),
    },
  });
};

type UpdateDesignerData = {
  nickname?: string;
  regionSido?: string | null;
  regionSigungu?: string | null;
  cancelPolicy?: 'ALWAYS' | 'BEFORE_DAYS' | 'NO_REFUND' | 'MANUAL';
  cancelBeforeDays?: number | null;
  cancelNotice?: string | null;
};

const updateDesigner = async (id: number, data: UpdateDesignerData) =>
  prisma.designer.update({
    where: { id: BigInt(id) },
    data,
  });

const deleteDesigner = async (id: number) =>
  prisma.designer.update({
    where: { id: BigInt(id) },
    data: { deletedAt: new Date() },
  });

type WeeklyScheduleInput = {
  weekday: number;
  startTime: string;
  endTime: string;
};

type ScheduleExceptionInput = {
  date: string;
  type: ScheduleExceptionType;
  startTime?: string;
  endTime?: string;
  memo?: string;
};

const lockDesignerRow = async (tx: Prisma.TransactionClient, designerId: bigint) => {
  await tx.$queryRaw`SELECT id FROM "Designer" WHERE id = ${designerId} FOR UPDATE`;
};

/** 미래 예약이 많아도 일괄 취소가 끝나도록 기본(5초)보다 넉넉하게 둔다. */
const STATUS_CHANGE_TX_TIMEOUT_MS = 30_000;

/**
 * 디자이너 활동 상태를 바꾼다. `INACTIVE`로 바꾸면 같은 트랜잭션에서 시작 전 `RESERVED` 예약을
 * 모두 취소하고 슬롯을 해제한다 ([OD-15](docs/OPEN-DECISIONS.md)). 디자이너 행을 `FOR UPDATE`로 잠가
 * 전환 중 예약 생성(`FOR SHARE`)이 새어 들어오지 않게 한다.
 */
const updateDesignerStatusWithCancellations = async (params: {
  designerId: number;
  status: DesignerStatus;
  changedById: string;
  reason: string;
  now: Date;
}) => {
  const id = BigInt(params.designerId);

  return prisma.$transaction(
    async (tx) => {
      await lockDesignerRow(tx, id);

      const current = await tx.designer.findFirst({ where: { id, deletedAt: null } });
      if (!current) {
        throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
      }

      const designer = await tx.designer.update({
        where: { id },
        data: { status: params.status },
      });

      const canceled =
        params.status === 'INACTIVE'
          ? await cancelUpcomingReservationsForDesigner(tx, {
              designerId: id,
              now: params.now,
              changedById: params.changedById,
              reason: params.reason,
            })
          : [];

      return { designer, canceled };
    },
    { timeout: STATUS_CHANGE_TX_TIMEOUT_MS },
  );
};

const replaceWeeklySchedules = async (designerId: number, schedules: WeeklyScheduleInput[]) => {
  const id = BigInt(designerId);

  return prisma.$transaction(async (tx) => {
    await lockDesignerRow(tx, id);

    await tx.weeklySchedule.deleteMany({ where: { designerId: id } });

    if (schedules.length > 0) {
      const weekdays = new Set(schedules.map((s) => s.weekday));
      if (weekdays.size !== schedules.length) {
        throw new AppError('weekday가 중복되었습니다.', 400, 'VALIDATION_FAILED');
      }

      await tx.weeklySchedule.createMany({
        data: schedules.map((s) => {
          const start = parseTimeOfDay(s.startTime);
          const end = parseTimeOfDay(s.endTime);
          return {
            designerId: id,
            weekday: s.weekday,
            startTime: timePartsToDate(start.hour, start.minute),
            endTime: timePartsToDate(end.hour, end.minute),
          };
        }),
      });
    }

    await syncSlotsForDesigner(tx, id);

    return tx.weeklySchedule.findMany({
      where: { designerId: id },
      orderBy: { weekday: 'asc' },
    });
  });
};

const upsertScheduleExceptions = async (
  designerId: number,
  exceptions: ScheduleExceptionInput[],
) => {
  const id = BigInt(designerId);

  return prisma.$transaction(async (tx) => {
    await lockDesignerRow(tx, id);

    const results = [];
    for (const item of exceptions) {
      const [y, m, d] = item.date.split('-').map(Number);
      if (!y || !m || !d) {
        throw new AppError('date는 YYYY-MM-DD 형식이어야 합니다.', 400, 'VALIDATION_FAILED');
      }
      const date = kstYmdToDateOnly(y, m, d);

      let startTime: Date | null = null;
      let endTime: Date | null = null;
      if (item.type === 'CUSTOM_HOURS') {
        if (!item.startTime || !item.endTime) {
          throw new AppError(
            'CUSTOM_HOURS는 startTime·endTime이 필요합니다.',
            400,
            'VALIDATION_FAILED',
          );
        }
        const start = parseTimeOfDay(item.startTime);
        const end = parseTimeOfDay(item.endTime);
        startTime = timePartsToDate(start.hour, start.minute);
        endTime = timePartsToDate(end.hour, end.minute);
      }

      const row = await tx.scheduleException.upsert({
        where: {
          designerId_date: { designerId: id, date },
        },
        create: {
          designerId: id,
          date,
          type: item.type,
          startTime,
          endTime,
          memo: item.memo ?? null,
        },
        update: {
          type: item.type,
          startTime,
          endTime,
          memo: item.memo ?? null,
        },
      });
      results.push(row);
    }

    await syncSlotsForDesigner(tx, id);
    return results;
  });
};

const createCalendarBlock = async (
  designerId: number,
  input: {
    type: CalendarBlockType;
    startAt: Date;
    endAt: Date;
    memo?: string;
  },
) => {
  const id = BigInt(designerId);
  assertThirtyMinuteGrid(input.startAt, 'startAt');
  assertThirtyMinuteGrid(input.endAt, 'endAt');
  assertHalfOpenRange(input.startAt, input.endAt);

  return prisma.$transaction(async (tx) => {
    await lockDesignerRow(tx, id);

    const overlappingBlock = await tx.calendarBlock.findFirst({
      where: {
        designerId: id,
        startAt: { lt: input.endAt },
        endAt: { gt: input.startAt },
      },
    });
    if (overlappingBlock) {
      throw new AppError('동일 디자이너의 차단 구간이 겹칩니다.', 409, 'CALENDAR_BLOCK_CONFLICT');
    }

    const overlappingReservation = await tx.reservation.findFirst({
      where: {
        designerId: id,
        deletedAt: null,
        reservationStatus: { in: ['RESERVED', 'PENDING'] },
        startAt: { lt: input.endAt },
        endAt: { gt: input.startAt },
      },
    });
    if (overlappingReservation) {
      throw new AppError('기존 예약과 차단 구간이 겹칩니다.', 409, 'CALENDAR_BLOCK_CONFLICT');
    }

    const slots = await tx.slot.findMany({
      where: {
        designerId: id,
        startAt: { lt: input.endAt },
        endAt: { gt: input.startAt },
      },
      orderBy: { startAt: 'asc' },
    });

    const nonAvailable = slots.find((s) => s.status !== 'AVAILABLE');
    if (nonAvailable) {
      throw new AppError(
        'RESERVED/BLOCKED 슬롯이 있어 차단할 수 없습니다.',
        409,
        'CALENDAR_BLOCK_CONFLICT',
      );
    }

    const block = await tx.calendarBlock.create({
      data: {
        designerId: id,
        type: input.type,
        startAt: input.startAt,
        endAt: input.endAt,
        memo: input.memo ?? null,
      },
    });

    for (const slot of slots) {
      const updated = await tx.slot.updateMany({
        where: {
          id: slot.id,
          status: 'AVAILABLE',
          version: slot.version,
        },
        data: {
          status: 'BLOCKED',
          calendarBlockId: block.id,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new AppError(
          '차단 등록 중 슬롯 충돌이 발생했습니다.',
          409,
          'CALENDAR_BLOCK_CONFLICT',
        );
      }
    }

    return block;
  });
};

const deleteCalendarBlock = async (designerId: number, blockId: number) => {
  const id = BigInt(designerId);
  const bid = BigInt(blockId);

  return prisma.$transaction(async (tx) => {
    await lockDesignerRow(tx, id);

    const block = await tx.calendarBlock.findFirst({
      where: { id: bid, designerId: id },
    });
    if (!block) {
      throw new AppError('차단을 찾을 수 없습니다.', 404, 'CALENDAR_BLOCK_NOT_FOUND');
    }

    const slots = await tx.slot.findMany({
      where: { designerId: id, calendarBlockId: bid },
      orderBy: { startAt: 'asc' },
    });

    for (const slot of slots) {
      if (slot.status !== 'BLOCKED') {
        continue;
      }

      const inHours = await isInstantInBusinessHours(tx, id, slot.startAt);
      if (inHours) {
        const updated = await tx.slot.updateMany({
          where: {
            id: slot.id,
            status: 'BLOCKED',
            calendarBlockId: bid,
            version: slot.version,
          },
          data: {
            status: 'AVAILABLE',
            calendarBlockId: null,
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new AppError(
            '차단 해제 중 슬롯 충돌이 발생했습니다.',
            409,
            'RESERVATION_TIME_CONFLICT',
          );
        }
      } else {
        const deleted = await tx.slot.deleteMany({
          where: {
            id: slot.id,
            status: 'BLOCKED',
            calendarBlockId: bid,
            version: slot.version,
          },
        });
        if (deleted.count === 0) {
          throw new AppError(
            '차단 해제 중 슬롯 충돌이 발생했습니다.',
            409,
            'RESERVATION_TIME_CONFLICT',
          );
        }
      }
    }

    await tx.calendarBlock.delete({ where: { id: bid } });
    return block;
  });
};

const findWeeklySchedulesByDesignerId = (designerId: number) =>
  prisma.weeklySchedule.findMany({
    where: { designerId: BigInt(designerId) },
    orderBy: { weekday: 'asc' },
  });

type ScheduleExceptionDateFilter = {
  from?: Date;
  to?: Date;
};

const findScheduleExceptionsByDesignerId = (
  designerId: number,
  filter: ScheduleExceptionDateFilter = {},
) =>
  prisma.scheduleException.findMany({
    where: {
      designerId: BigInt(designerId),
      ...(filter.from || filter.to
        ? {
            date: {
              ...(filter.from ? { gte: filter.from } : {}),
              ...(filter.to ? { lte: filter.to } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: 'asc' },
  });

export {
  findDesignerList,
  findDesignerById,
  findOwnDesignerByUserId,
  findPublicDesignerById,
  createDesigner,
  updateDesigner,
  deleteDesigner,
  updateDesignerStatusWithCancellations,
  findWeeklySchedulesByDesignerId,
  findScheduleExceptionsByDesignerId,
  replaceWeeklySchedules,
  upsertScheduleExceptions,
  createCalendarBlock,
  deleteCalendarBlock,
  encodeCursor,
  decodeCursor,
};

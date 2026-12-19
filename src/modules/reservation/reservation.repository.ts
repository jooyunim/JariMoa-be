import { Prisma, type ReservationStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { addMinutes } from '../../lib/kst';
import { AppError } from '../../lib/error';
import { publicDesignerWhere } from '../../lib/designer-visibility';
import { isInstantInBusinessHours } from '../../lib/slot-sync';

const reservationDetailInclude = {
  service: true,
  designer: {
    select: {
      id: true,
      userId: true,
      nickname: true,
      workplaceName: true,
      regionSido: true,
      regionSigungu: true,
      address: true,
      status: true,
      deletedAt: true,
    },
  },
  // 디자이너 예약 관리 화면의 고객 표시용. 연락처·이메일은 내보내지 않는다.
  user: {
    select: { name: true },
  },
} satisfies Prisma.ReservationInclude;

type Tx = Prisma.TransactionClient;

const findReservationById = (id: number) =>
  prisma.reservation.findFirst({
    where: { id: BigInt(id), deletedAt: null },
    include: reservationDetailInclude,
  });

const findReservationsByUserId = (userId: string) =>
  prisma.reservation.findMany({
    where: { userId, deletedAt: null },
    include: reservationDetailInclude,
    orderBy: { startAt: 'desc' },
  });

const findReservationsByDesignerId = (designerId: number) =>
  prisma.reservation.findMany({
    where: { designerId: BigInt(designerId), deletedAt: null },
    include: reservationDetailInclude,
    orderBy: { startAt: 'asc' },
  });

const findStatusHistory = (reservationId: number) =>
  prisma.reservationStatusHistory.findMany({
    where: { reservationId: BigInt(reservationId) },
    orderBy: { createdAt: 'asc' },
  });

const listSlotStarts = (startAt: Date, endAt: Date): Date[] => {
  const starts: Date[] = [];
  for (
    let cursor = new Date(startAt);
    cursor.getTime() < endAt.getTime();
    cursor = addMinutes(cursor, 30)
  ) {
    starts.push(new Date(cursor));
  }
  return starts;
};

const claimSlotsForReservation = async (
  tx: Tx,
  params: {
    designerId: bigint;
    reservationId: bigint;
    startAt: Date;
    endAt: Date;
  },
): Promise<void> => {
  const starts = listSlotStarts(params.startAt, params.endAt);
  if (starts.length === 0) {
    throw new AppError('예약 구간이 올바르지 않습니다.', 400, 'VALIDATION_FAILED');
  }

  const slots = await tx.slot.findMany({
    where: {
      designerId: params.designerId,
      startAt: { in: starts },
    },
    orderBy: { startAt: 'asc' },
  });

  if (slots.length !== starts.length) {
    throw new AppError('예약 가능한 슬롯이 없습니다.', 400, 'OUTSIDE_BUSINESS_HOURS');
  }

  for (const slot of slots) {
    if (slot.status !== 'AVAILABLE') {
      if (slot.status === 'BLOCKED') {
        throw new AppError('차단된 시간대입니다.', 400, 'OUTSIDE_BUSINESS_HOURS');
      }
      throw new AppError('이미 예약된 시간대입니다.', 409, 'RESERVATION_TIME_CONFLICT');
    }
  }

  for (const slot of slots) {
    const updated = await tx.slot.updateMany({
      where: {
        id: slot.id,
        status: 'AVAILABLE',
        version: slot.version,
      },
      data: {
        status: 'RESERVED',
        reservationId: params.reservationId,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new AppError('예약 시간 충돌이 발생했습니다.', 409, 'RESERVATION_TIME_CONFLICT');
    }
  }
};

const lockReservationRow = async (tx: Tx, reservationId: bigint) => {
  await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id = ${reservationId} FOR UPDATE`;
};

/** PostgreSQL `lock_not_available` (lock_timeout 초과). */
const PG_LOCK_NOT_AVAILABLE = '55P03';

/**
 * Prisma raw query가 lock_timeout으로 실패했는지. 드라이버 어댑터 오류는
 * `P2010` + `meta.driverAdapterError.cause.originalCode`로 PostgreSQL 코드를 넘긴다.
 */
const isLockTimeoutError = (error: unknown): boolean => {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2010') {
    return false;
  }
  const adapterError: unknown = error.meta?.driverAdapterError;
  if (!(adapterError instanceof Error)) {
    return false;
  }
  const cause: unknown = adapterError.cause;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'originalCode' in cause &&
    cause.originalCode === PG_LOCK_NOT_AVAILABLE
  );
};

/**
 * 새 점유(예약 생성·일정 변경) 직전에 디자이너가 예약 가능한지 트랜잭션 안에서 다시 확인한다.
 * 디자이너 행을 `FOR SHARE`로 잠가, 활동 중지 전환(`FOR UPDATE` + 미래 예약 일괄 취소)과 겹쳐도
 * 새 예약이 취소 대상에서 빠지지 않게 한다 ([OD-15](docs/OPEN-DECISIONS.md)).
 * 잠금 순서: 디자이너 → 예약 → 슬롯.
 *
 * 전환 트랜잭션은 미래 예약이 많으면 오래 걸린다(최대 30초). 이 트랜잭션은 기본 5초라서 그대로
 * 기다리면 만료(P2028)되어 500이 된다. 잠금 대기만 3초로 제한하고, 넘으면 409로 다시 시도를 안내한다.
 * 제한은 이 잠금에만 걸고 곧바로 되돌린다 (슬롯 갱신 등 뒤 단계의 대기에는 영향 없음).
 */
const assertDesignerBookableInTx = async (tx: Tx, designerId: bigint): Promise<void> => {
  await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
  try {
    await tx.$queryRaw`SELECT id FROM "Designer" WHERE id = ${designerId} FOR SHARE`;
  } catch (error: unknown) {
    if (isLockTimeoutError(error)) {
      throw new AppError(
        '디자이너 정보가 변경되는 중입니다. 잠시 후 다시 시도해 주세요.',
        409,
        'RESERVATION_TIME_CONFLICT',
      );
    }
    throw error;
  }
  await tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`;

  const designer = await tx.designer.findFirst({
    where: { id: designerId, ...publicDesignerWhere },
    select: { id: true },
  });
  if (!designer) {
    throw new AppError('예약할 수 없는 디자이너입니다.', 404, 'DESIGNER_NOT_AVAILABLE');
  }
};

const releaseSlotsForReservation = async (
  tx: Tx,
  params: {
    designerId: bigint;
    reservationId: bigint;
    startAt: Date;
    endAt: Date;
  },
): Promise<void> => {
  const slots = await tx.slot.findMany({
    where: {
      designerId: params.designerId,
      reservationId: params.reservationId,
      startAt: { gte: params.startAt, lt: params.endAt },
    },
    orderBy: { startAt: 'asc' },
  });

  for (const slot of slots) {
    const inHours = await isInstantInBusinessHours(tx, params.designerId, slot.startAt);
    if (inHours) {
      const updated = await tx.slot.updateMany({
        where: {
          id: slot.id,
          reservationId: params.reservationId,
          status: 'RESERVED',
          version: slot.version,
        },
        data: {
          status: 'AVAILABLE',
          reservationId: null,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new AppError('슬롯 해제 중 충돌이 발생했습니다.', 409, 'RESERVATION_TIME_CONFLICT');
      }
    } else {
      const deleted = await tx.slot.deleteMany({
        where: {
          id: slot.id,
          reservationId: params.reservationId,
          status: 'RESERVED',
          version: slot.version,
        },
      });
      if (deleted.count === 0) {
        throw new AppError('슬롯 해제 중 충돌이 발생했습니다.', 409, 'RESERVATION_TIME_CONFLICT');
      }
    }
  }
};

const createReservedReservation = async (params: {
  userId: string;
  designerId: number;
  serviceId: number;
  startAt: Date;
  endAt: Date;
  priceSnapshot: number;
  requestMessage?: string;
}) => {
  const designerId = BigInt(params.designerId);
  const serviceId = BigInt(params.serviceId);

  return prisma.$transaction(async (tx) => {
    await assertDesignerBookableInTx(tx, designerId);

    const reservation = await tx.reservation.create({
      data: {
        userId: params.userId,
        designerId,
        serviceId,
        startAt: params.startAt,
        endAt: params.endAt,
        reservationStatus: 'RESERVED',
        priceSnapshot: params.priceSnapshot,
        requestMessage: params.requestMessage ?? null,
      },
    });

    await tx.reservationStatusHistory.create({
      data: {
        reservationId: reservation.id,
        fromStatus: null,
        toStatus: 'RESERVED',
        changedById: params.userId,
        reason: null,
      },
    });

    await claimSlotsForReservation(tx, {
      designerId,
      reservationId: reservation.id,
      startAt: params.startAt,
      endAt: params.endAt,
    });

    return tx.reservation.findFirstOrThrow({
      where: { id: reservation.id },
      include: reservationDetailInclude,
    });
  });
};

const cancelReservationWithSlots = async (params: {
  reservationId: number;
  changedById: string;
  reason?: string;
}) => {
  const id = BigInt(params.reservationId);

  return prisma.$transaction(async (tx) => {
    await lockReservationRow(tx, id);

    const reservation = await tx.reservation.findFirst({
      where: { id, deletedAt: null },
    });
    if (!reservation) {
      throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
    }
    if (reservation.reservationStatus !== 'RESERVED') {
      throw new AppError('취소할 수 없는 예약 상태입니다.', 400, 'VALIDATION_FAILED');
    }

    await cancelLockedReservation(tx, reservation, params);

    return tx.reservation.findFirstOrThrow({
      where: { id },
      include: reservationDetailInclude,
    });
  });
};

/** 잠근 `RESERVED` 예약을 `CANCELED`로 바꾸고 이력을 남긴 뒤 슬롯을 해제한다. */
const cancelLockedReservation = async (
  tx: Tx,
  reservation: { id: bigint; designerId: bigint; startAt: Date; endAt: Date },
  params: { changedById: string; reason?: string },
): Promise<void> => {
  await tx.reservation.update({
    where: { id: reservation.id },
    data: { reservationStatus: 'CANCELED' },
  });

  await tx.reservationStatusHistory.create({
    data: {
      reservationId: reservation.id,
      fromStatus: 'RESERVED',
      toStatus: 'CANCELED',
      changedById: params.changedById,
      reason: params.reason ?? null,
    },
  });

  await releaseSlotsForReservation(tx, {
    designerId: reservation.designerId,
    reservationId: reservation.id,
    startAt: reservation.startAt,
    endAt: reservation.endAt,
  });
};

/**
 * 디자이너의 시작 전(`startAt > now`) `RESERVED` 예약을 모두 취소한다 ([OD-15](docs/OPEN-DECISIONS.md)).
 * 호출하는 쪽이 같은 트랜잭션에서 디자이너 행을 `FOR UPDATE`로 먼저 잠가야 한다.
 * 예약마다 행을 잠그고 상태를 다시 확인해, 그사이 고객이 취소한 예약은 건너뛴다.
 */
const cancelUpcomingReservationsForDesigner = async (
  tx: Tx,
  params: { designerId: bigint; now: Date; changedById: string; reason: string },
): Promise<{ id: bigint; userId: string }[]> => {
  const targets = await tx.reservation.findMany({
    where: {
      designerId: params.designerId,
      deletedAt: null,
      reservationStatus: 'RESERVED',
      startAt: { gt: params.now },
    },
    select: { id: true },
    orderBy: { startAt: 'asc' },
  });

  const canceled: { id: bigint; userId: string }[] = [];
  for (const target of targets) {
    await lockReservationRow(tx, target.id);
    const reservation = await tx.reservation.findFirst({
      where: { id: target.id, deletedAt: null },
    });
    if (!reservation || reservation.reservationStatus !== 'RESERVED') {
      continue;
    }
    await cancelLockedReservation(tx, reservation, {
      changedById: params.changedById,
      reason: params.reason,
    });
    canceled.push({ id: reservation.id, userId: reservation.userId });
  }
  return canceled;
};

const updateReservationStatusOnly = async (params: {
  reservationId: number;
  fromStatus: ReservationStatus;
  toStatus: ReservationStatus;
  changedById: string;
  reason?: string;
}) => {
  const id = BigInt(params.reservationId);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.reservation.updateMany({
      where: {
        id,
        deletedAt: null,
        reservationStatus: params.fromStatus,
      },
      data: { reservationStatus: params.toStatus },
    });
    if (updated.count === 0) {
      throw new AppError('예약 상태를 변경할 수 없습니다.', 409, 'RESERVATION_TIME_CONFLICT');
    }

    await tx.reservationStatusHistory.create({
      data: {
        reservationId: id,
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
        changedById: params.changedById,
        reason: params.reason ?? null,
      },
    });

    return tx.reservation.findFirstOrThrow({
      where: { id },
      include: reservationDetailInclude,
    });
  });
};

const rescheduleReservation = async (params: {
  reservationId: number;
  userId: string;
  newStartAt: Date;
  newEndAt: Date;
}) => {
  const id = BigInt(params.reservationId);

  return prisma.$transaction(async (tx) => {
    // 예약의 designerId는 바뀌지 않으므로 잠금 전에 읽어도 된다. 잠금 순서(디자이너 → 예약)를 지킨다.
    const owner = await tx.reservation.findFirst({
      where: { id, deletedAt: null },
      select: { designerId: true },
    });
    if (!owner) {
      throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
    }
    await assertDesignerBookableInTx(tx, owner.designerId);
    await lockReservationRow(tx, id);

    const reservation = await tx.reservation.findFirst({
      where: { id, deletedAt: null },
    });
    if (!reservation) {
      throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
    }
    if (reservation.reservationStatus !== 'RESERVED') {
      throw new AppError('수정할 수 없는 예약 상태입니다.', 400, 'VALIDATION_FAILED');
    }
    if (reservation.userId !== params.userId) {
      throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
    }

    await releaseSlotsForReservation(tx, {
      designerId: reservation.designerId,
      reservationId: id,
      startAt: reservation.startAt,
      endAt: reservation.endAt,
    });

    await claimSlotsForReservation(tx, {
      designerId: reservation.designerId,
      reservationId: id,
      startAt: params.newStartAt,
      endAt: params.newEndAt,
    });

    await tx.reservation.update({
      where: { id },
      data: {
        startAt: params.newStartAt,
        endAt: params.newEndAt,
      },
    });

    return tx.reservation.findFirstOrThrow({
      where: { id },
      include: reservationDetailInclude,
    });
  });
};

const findDesignerById = (id: number) => prisma.designer.findUnique({ where: { id: BigInt(id) } });

const findServiceById = (id: number) =>
  prisma.service.findFirst({
    where: { id: BigInt(id), deletedAt: null },
  });

/** 예약 가능 시간 조회용. `[from, to)` 구간 슬롯의 시작 시각·상태만 읽는다. */
const findSlotsInRange = (designerId: bigint, from: Date, to: Date) =>
  prisma.slot.findMany({
    where: { designerId, startAt: { gte: from, lt: to } },
    select: { startAt: true, status: true },
  });

const loadScheduleForInterval = async (designerId: bigint, startAt: Date, endAt: Date) => {
  const weeklies = await prisma.weeklySchedule.findMany({ where: { designerId } });
  const exceptions = await prisma.scheduleException.findMany({
    where: { designerId },
  });
  const blocks = await prisma.calendarBlock.findMany({
    where: {
      designerId,
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
  });
  return { weeklies, exceptions, blocks };
};

export {
  findReservationById,
  findReservationsByUserId,
  findReservationsByDesignerId,
  findStatusHistory,
  createReservedReservation,
  cancelReservationWithSlots,
  cancelUpcomingReservationsForDesigner,
  updateReservationStatusOnly,
  rescheduleReservation,
  findDesignerById,
  findServiceById,
  loadScheduleForInterval,
  findSlotsInRange,
  listSlotStarts,
};

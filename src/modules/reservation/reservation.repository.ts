import type { Prisma, ReservationStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { addMinutes } from '../../lib/kst';
import { AppError } from '../../lib/error';
import { isInstantInBusinessHours } from '../../lib/slot-sync';

const reservationDetailInclude = {
  service: true,
  designer: {
    select: {
      id: true,
      userId: true,
      nickname: true,
      status: true,
      deletedAt: true,
    },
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

    await tx.reservation.update({
      where: { id },
      data: { reservationStatus: 'CANCELED' },
    });

    await tx.reservationStatusHistory.create({
      data: {
        reservationId: id,
        fromStatus: 'RESERVED',
        toStatus: 'CANCELED',
        changedById: params.changedById,
        reason: params.reason ?? null,
      },
    });

    await releaseSlotsForReservation(tx, {
      designerId: reservation.designerId,
      reservationId: id,
      startAt: reservation.startAt,
      endAt: reservation.endAt,
    });

    return tx.reservation.findFirstOrThrow({
      where: { id },
      include: reservationDetailInclude,
    });
  });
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
  updateReservationStatusOnly,
  rescheduleReservation,
  findDesignerById,
  findServiceById,
  loadScheduleForInterval,
  findSlotsInRange,
  listSlotStarts,
};

import type { CalendarBlock, ScheduleException, WeeklySchedule } from '@prisma/client';
import { AppError } from '../../lib/error';
import {
  addKstDays,
  addMinutes,
  getKstYmd,
  kstYmdToDateOnly,
  parseDateOnlyToKstYmd,
  startOfKstDay,
} from '../../lib/kst';
import { assertThirtyMinuteGrid } from '../../lib/slot-grid';
import { getBusinessWindowsForDay, overlaps } from '../../lib/slot-sync';
import { findPublicDesignerById } from '../designer/designer.repository';
import { createNotificationService } from '../notification/notification.service';
import {
  cancelReservationWithSlots,
  createReservedReservation,
  findDesignerById,
  findReservationById,
  findReservationsByDesignerId,
  findReservationsByUserId,
  findServiceById,
  findStatusHistory,
  listSlotStarts,
  loadScheduleForInterval,
  rescheduleReservation,
  updateReservationStatusOnly,
} from './reservation.repository';

/** 고객 예약 가능: D+0 ~ D+55 (56일) */
const BOOKING_RANGE_DAYS = 56;

type JsonReservation = Record<string, unknown>;

/** 예약 트랜잭션 커밋 후 발송. 실패해도 예약 API는 성공 유지. */
const notifyReservationEvent = async (params: {
  notificationType: 'RESERVED' | 'UPDATED' | 'CANCELED';
  reservationId: bigint;
  clientUserId: string;
  designerUserId: string;
  content: string;
}): Promise<void> => {
  try {
    await createNotificationService({
      notificationType: params.notificationType,
      content: params.content,
      reservationId: Number(params.reservationId),
      receiverIds: [params.clientUserId, params.designerUserId],
    });
  } catch (error: unknown) {
    console.error(
      `[notification] ${params.notificationType} failed reservationId=${String(params.reservationId)}`,
      error,
    );
  }
};

const toJsonReservation = (row: {
  id: bigint;
  userId: string;
  designerId: bigint;
  serviceId: bigint;
  startAt: Date;
  endAt: Date;
  reservationStatus: string;
  requestMessage: string | null;
  priceSnapshot: number | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  service?: { id: bigint; name: string; price: number; durationMinutes: number };
  designer?: {
    id: bigint;
    userId: string;
    nickname: string;
    status: string;
    deletedAt: Date | null;
  };
}): JsonReservation => ({
  id: String(row.id),
  userId: row.userId,
  designerId: String(row.designerId),
  serviceId: String(row.serviceId),
  startAt: row.startAt.toISOString(),
  endAt: row.endAt.toISOString(),
  reservationStatus: row.reservationStatus,
  requestMessage: row.requestMessage,
  priceSnapshot: row.priceSnapshot,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  deletedAt: row.deletedAt?.toISOString() ?? null,
  ...(row.service && {
    service: {
      id: String(row.service.id),
      name: row.service.name,
      price: row.service.price,
      durationMinutes: row.service.durationMinutes,
    },
  }),
  ...(row.designer && {
    designer: {
      id: String(row.designer.id),
      userId: row.designer.userId,
      nickname: row.designer.nickname,
      status: row.designer.status,
    },
  }),
});

const assertStartWithinBookingRange = (startAt: Date, now: Date): void => {
  const todayStart = startOfKstDay(now);
  const startDay = startOfKstDay(startAt);
  const maxExclusive = addKstDays(todayStart, BOOKING_RANGE_DAYS);

  if (startDay.getTime() < todayStart.getTime() || startDay.getTime() >= maxExclusive.getTime()) {
    throw new AppError(
      '예약 가능 범위(오늘부터 56일)를 벗어났습니다.',
      400,
      'RESERVATION_OUT_OF_RANGE',
    );
  }
};

const assertNotTooLate = (startAt: Date, now: Date): void => {
  if (startAt.getTime() < now.getTime()) {
    throw new AppError('과거 시각으로는 예약할 수 없습니다.', 400, 'RESERVATION_TOO_LATE');
  }
  const deadline = startAt.getTime() - 30 * 60 * 1000;
  if (now.getTime() > deadline) {
    throw new AppError('시작 30분 전까지만 예약할 수 있습니다.', 400, 'RESERVATION_TOO_LATE');
  }
};

const assertIntervalInSchedule = (
  startAt: Date,
  endAt: Date,
  weeklies: WeeklySchedule[],
  exceptions: ScheduleException[],
  blocks: CalendarBlock[],
): void => {
  if (blocks.some((b) => overlaps(startAt, endAt, b.startAt, b.endAt))) {
    throw new AppError('차단된 시간대입니다.', 400, 'OUTSIDE_BUSINESS_HOURS');
  }

  const starts = listSlotStarts(startAt, endAt);
  for (const slotStart of starts) {
    const slotEnd = addMinutes(slotStart, 30);
    const dayStart = startOfKstDay(slotStart);
    const ymd = getKstYmd(dayStart);
    const dateKey = kstYmdToDateOnly(ymd.year, ymd.month, ymd.day).toISOString().slice(0, 10);
    const dayExceptions = exceptions.filter((ex) => {
      const exYmd = parseDateOnlyToKstYmd(ex.date);
      const exKey = kstYmdToDateOnly(exYmd.year, exYmd.month, exYmd.day).toISOString().slice(0, 10);
      return exKey === dateKey;
    });
    const windows = getBusinessWindowsForDay(dayStart, weeklies, dayExceptions);
    const covered = windows.some(
      (w) => slotStart.getTime() >= w.startAt.getTime() && slotEnd.getTime() <= w.endAt.getTime(),
    );
    if (!covered) {
      throw new AppError('영업시간 밖입니다.', 400, 'OUTSIDE_BUSINESS_HOURS');
    }
  }
};

const validateNewInterval = async (params: {
  designerId: number;
  startAt: Date;
  endAt: Date;
  now?: Date;
}): Promise<void> => {
  const now = params.now ?? new Date();
  assertThirtyMinuteGrid(params.startAt, 'startAt');
  assertThirtyMinuteGrid(params.endAt, 'endAt');
  assertNotTooLate(params.startAt, now);
  assertStartWithinBookingRange(params.startAt, now);

  const { weeklies, exceptions, blocks } = await loadScheduleForInterval(
    BigInt(params.designerId),
    params.startAt,
    params.endAt,
  );
  assertIntervalInSchedule(params.startAt, params.endAt, weeklies, exceptions, blocks);
};

const createReservationService = async (
  userId: string,
  body: {
    designerId: number;
    serviceId: number;
    startAt: string;
    requestMessage?: string;
  },
) => {
  // 활동 중지·정지·탈퇴 디자이너는 예약 불가 ([OD-15](docs/OPEN-DECISIONS.md))
  const designer = await findPublicDesignerById(body.designerId);
  if (!designer) {
    throw new AppError('예약할 수 없는 디자이너입니다.', 404, 'DESIGNER_NOT_AVAILABLE');
  }

  const service = await findServiceById(body.serviceId);
  if (!service) {
    throw new AppError('시술을 찾을 수 없습니다.', 404, 'SERVICE_NOT_FOUND');
  }
  if (service.designerId !== designer.id) {
    throw new AppError('시술이 해당 디자이너 소유가 아닙니다.', 400, 'SERVICE_DESIGNER_MISMATCH');
  }
  if (service.durationMinutes <= 0 || service.durationMinutes % 30 !== 0) {
    throw new AppError('시술 시간은 30분 배수여야 합니다.', 400, 'VALIDATION_FAILED');
  }

  const startAt = new Date(body.startAt);
  const endAt = addMinutes(startAt, service.durationMinutes);
  await validateNewInterval({ designerId: body.designerId, startAt, endAt });

  const created = await createReservedReservation({
    userId,
    designerId: body.designerId,
    serviceId: body.serviceId,
    startAt,
    endAt,
    priceSnapshot: service.price,
    requestMessage: body.requestMessage,
  });

  await notifyReservationEvent({
    notificationType: 'RESERVED',
    reservationId: created.id,
    clientUserId: created.userId,
    designerUserId: created.designer.userId,
    content: '예약이 확정되었습니다.',
  });

  return toJsonReservation(created);
};

const getMyReservationsService = async (userId: string) => {
  const rows = await findReservationsByUserId(userId);
  return rows.map(toJsonReservation);
};

const getDesignerReservationsService = async (designerId: number, userId: string) => {
  const designer = await findDesignerById(designerId);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  if (designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  const rows = await findReservationsByDesignerId(designerId);
  return rows.map(toJsonReservation);
};

const getReservationByIdService = async (
  reservationId: number,
  user: { id: string; role: string },
) => {
  const row = await findReservationById(reservationId);
  if (!row) {
    throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
  }

  if (user.role === 'ADMIN') {
    return toJsonReservation(row);
  }
  if (user.role === 'CLIENT' && row.userId === user.id) {
    return toJsonReservation(row);
  }
  if (user.role === 'DESIGNER' && row.designer.userId === user.id) {
    return toJsonReservation(row);
  }
  throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
};

const getReservationHistoryService = async (
  reservationId: number,
  user: { id: string; role: string },
) => {
  await getReservationByIdService(reservationId, user);
  const history = await findStatusHistory(reservationId);
  return history.map((h) => ({
    id: String(h.id),
    reservationId: String(h.reservationId),
    fromStatus: h.fromStatus,
    toStatus: h.toStatus,
    changedById: h.changedById,
    reason: h.reason,
    createdAt: h.createdAt.toISOString(),
  }));
};

const cancelByClientService = async (reservationId: number, userId: string) => {
  const row = await findReservationById(reservationId);
  if (!row) {
    throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
  }
  if (row.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  // CancelPolicy later — 현재는 RESERVED면 즉시 취소
  const canceled = await cancelReservationWithSlots({
    reservationId,
    changedById: userId,
  });

  await notifyReservationEvent({
    notificationType: 'CANCELED',
    reservationId: canceled.id,
    clientUserId: canceled.userId,
    designerUserId: canceled.designer.userId,
    content: '예약이 취소되었습니다.',
  });

  return toJsonReservation(canceled);
};

const cancelByDesignerService = async (reservationId: number, userId: string, reason?: string) => {
  const row = await findReservationById(reservationId);
  if (!row) {
    throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
  }
  if (row.designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  const canceled = await cancelReservationWithSlots({
    reservationId,
    changedById: userId,
    reason,
  });

  await notifyReservationEvent({
    notificationType: 'CANCELED',
    reservationId: canceled.id,
    clientUserId: canceled.userId,
    designerUserId: canceled.designer.userId,
    content: '예약이 취소되었습니다.',
  });

  return toJsonReservation(canceled);
};

const isSameKstDay = (a: Date, b: Date): boolean => {
  const ay = getKstYmd(a);
  const by = getKstYmd(b);
  return ay.year === by.year && ay.month === by.month && ay.day === by.day;
};

const patchStatusService = async (
  reservationId: number,
  userId: string,
  status: 'COMPLETED' | 'NO_SHOW',
  reason?: string,
) => {
  const row = await findReservationById(reservationId);
  if (!row) {
    throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
  }
  if (row.designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }

  const now = new Date();
  const from = row.reservationStatus;

  if (from === 'RESERVED') {
    const updated = await updateReservationStatusOnly({
      reservationId,
      fromStatus: 'RESERVED',
      toStatus: status,
      changedById: userId,
      reason,
    });
    return toJsonReservation(updated);
  }

  if ((from === 'COMPLETED' || from === 'NO_SHOW') && from !== status) {
    // COMPLETED ↔ NO_SHOW: 당일 23:59까지
    if (!isSameKstDay(row.startAt, now)) {
      throw new AppError(
        '완료·노쇼 상호 변경은 예약 당일까지만 가능합니다.',
        400,
        'VALIDATION_FAILED',
      );
    }
    const updated = await updateReservationStatusOnly({
      reservationId,
      fromStatus: from,
      toStatus: status,
      changedById: userId,
      reason,
    });
    return toJsonReservation(updated);
  }

  throw new AppError('변경할 수 없는 예약 상태입니다.', 400, 'VALIDATION_FAILED');
};

const rescheduleReservationService = async (
  reservationId: number,
  userId: string,
  startAtIso: string,
) => {
  const row = await findReservationById(reservationId);
  if (!row) {
    throw new AppError('예약을 찾을 수 없습니다.', 404, 'RESERVATION_NOT_FOUND');
  }
  if (row.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  if (row.reservationStatus !== 'RESERVED') {
    throw new AppError('수정할 수 없는 예약 상태입니다.', 400, 'VALIDATION_FAILED');
  }
  // 일정 변경도 새 점유라서 활동 중지·정지·탈퇴 디자이너면 거절한다 ([OD-15](docs/OPEN-DECISIONS.md)).
  const designer = await findPublicDesignerById(Number(row.designerId));
  if (!designer) {
    throw new AppError('예약할 수 없는 디자이너입니다.', 404, 'DESIGNER_NOT_AVAILABLE');
  }

  const startAt = new Date(startAtIso);
  const endAt = addMinutes(startAt, row.service.durationMinutes);
  await validateNewInterval({
    designerId: Number(row.designerId),
    startAt,
    endAt,
  });

  const updated = await rescheduleReservation({
    reservationId,
    userId,
    newStartAt: startAt,
    newEndAt: endAt,
  });

  await notifyReservationEvent({
    notificationType: 'UPDATED',
    reservationId: updated.id,
    clientUserId: updated.userId,
    designerUserId: updated.designer.userId,
    content: '예약 일정이 변경되었습니다.',
  });

  return toJsonReservation(updated);
};

export {
  createReservationService,
  getMyReservationsService,
  getDesignerReservationsService,
  getReservationByIdService,
  getReservationHistoryService,
  cancelByClientService,
  cancelByDesignerService,
  patchStatusService,
  rescheduleReservationService,
};

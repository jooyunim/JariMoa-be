import type { NotificationStatus, NotificationType, Prisma, Role } from '@prisma/client';
import prisma from '../../lib/prisma';
import {
  notificationCursorSchema,
  parseWithZod,
  type NotificationCursor,
} from './notification.schema';

const RECIPIENT_CHUNK_SIZE = 500;

const encodeCursor = (payload: NotificationCursor) =>
  Buffer.from(JSON.stringify(payload)).toString('base64');

const decodeCursor = (cursor: string): NotificationCursor => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
  } catch {
    parsed = null;
  }
  return parseWithZod(notificationCursorSchema, parsed);
};

type RecipientWithNotification = Prisma.NotificationRecipientGetPayload<{
  include: { notification: true };
}>;

const findMyNotifications = async (
  receiverId: string,
  limit: number,
  cursor?: string,
  status?: NotificationStatus,
) => {
  const take = limit + 1;
  const decoded = cursor ? decodeCursor(cursor) : null;

  const where: Prisma.NotificationRecipientWhereInput = {
    receiverId,
    ...(status ? { notificationStatus: status } : {}),
    ...(decoded
      ? {
          OR: [
            { createdAt: { lt: new Date(decoded.createdAt) } },
            {
              createdAt: new Date(decoded.createdAt),
              id: { lt: BigInt(decoded.id) },
            },
          ],
        }
      : {}),
  };

  const rows = await prisma.notificationRecipient.findMany({
    where,
    take,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { notification: true },
  });

  const hasNext = rows.length > limit;
  const data = hasNext ? rows.slice(0, limit) : rows;
  const last = data[data.length - 1];
  const nextCursor = hasNext
    ? encodeCursor({ id: String(last.id), createdAt: last.createdAt.toISOString() })
    : null;

  return { data, nextCursor };
};

const countUnread = async (receiverId: string) =>
  prisma.notificationRecipient.count({
    where: { receiverId, notificationStatus: 'UNREAD' },
  });

const findRecipientForUser = async (notificationId: number, receiverId: string) =>
  prisma.notificationRecipient.findFirst({
    where: {
      notificationId: BigInt(notificationId),
      receiverId,
    },
    include: { notification: true },
  });

const markRecipientRead = async (recipientId: bigint) =>
  prisma.notificationRecipient.update({
    where: { id: recipientId },
    data: { notificationStatus: 'READ' },
    include: { notification: true },
  });

const markAllRead = async (receiverId: string) => {
  const result = await prisma.notificationRecipient.updateMany({
    where: { receiverId, notificationStatus: 'UNREAD' },
    data: { notificationStatus: 'READ' },
  });
  return result.count;
};

type CreateNotificationInput = {
  notificationType: NotificationType;
  content?: string | null;
  reservationId?: number | null;
  receiverIds: string[];
};

const createNotificationWithRecipients = async (input: CreateNotificationInput) => {
  const uniqueReceiverIds = [...new Set(input.receiverIds)];
  if (uniqueReceiverIds.length === 0) {
    return null;
  }

  return prisma.$transaction(async (tx) => {
    const notification = await tx.notification.create({
      data: {
        notificationType: input.notificationType,
        content: input.content ?? null,
        reservationId:
          input.reservationId === undefined || input.reservationId === null
            ? null
            : BigInt(input.reservationId),
      },
    });

    for (let i = 0; i < uniqueReceiverIds.length; i += RECIPIENT_CHUNK_SIZE) {
      const chunk = uniqueReceiverIds.slice(i, i + RECIPIENT_CHUNK_SIZE);
      await tx.notificationRecipient.createMany({
        data: chunk.map((receiverId) => ({
          notificationId: notification.id,
          receiverId,
        })),
      });
    }

    return notification;
  });
};

type TryCreateReservationReminderInput = {
  reservationId: bigint;
  windowStart: Date;
  windowEnd: Date;
  content: string;
};

/**
 * 예약 행 잠금 후 RESERVED·startAt 구간을 재검증하고 REMINDER를 1회 생성.
 * 취소·일정 변경·이미 발송된 경우 skipped.
 */
const tryCreateReservationReminder = async (
  input: TryCreateReservationReminderInput,
): Promise<'sent' | 'skipped'> =>
  prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id = ${input.reservationId} FOR UPDATE`;

    const reservation = await tx.reservation.findFirst({
      where: {
        id: input.reservationId,
        deletedAt: null,
        reservationStatus: 'RESERVED',
        startAt: {
          gte: input.windowStart,
          lt: input.windowEnd,
        },
      },
      select: { id: true, userId: true },
    });

    if (!reservation) {
      return 'skipped';
    }

    const existing = await tx.notification.findFirst({
      where: {
        reservationId: reservation.id,
        notificationType: 'REMINDER',
      },
      select: { id: true },
    });

    if (existing) {
      return 'skipped';
    }

    const notification = await tx.notification.create({
      data: {
        notificationType: 'REMINDER',
        content: input.content,
        reservationId: reservation.id,
      },
    });

    await tx.notificationRecipient.create({
      data: {
        notificationId: notification.id,
        receiverId: reservation.userId,
      },
    });

    return 'sent';
  });

const findAudienceUserIds = async (audience: 'CLIENT' | 'DESIGNER' | 'ALL') => {
  const roles: Role[] =
    audience === 'ALL' ? ['CLIENT', 'DESIGNER'] : audience === 'CLIENT' ? ['CLIENT'] : ['DESIGNER'];

  const users = await prisma.user.findMany({
    where: {
      role: { in: roles },
      deletedAt: null,
    },
    select: { id: true },
  });

  return users.map((user) => user.id);
};

export {
  findMyNotifications,
  countUnread,
  findRecipientForUser,
  markRecipientRead,
  markAllRead,
  createNotificationWithRecipients,
  tryCreateReservationReminder,
  findAudienceUserIds,
  RECIPIENT_CHUNK_SIZE,
};
export type {
  RecipientWithNotification,
  CreateNotificationInput,
  TryCreateReservationReminderInput,
};

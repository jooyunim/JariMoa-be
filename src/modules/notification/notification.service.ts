import type { Notification, NotificationStatus, NotificationType } from '@prisma/client';
import { AppError } from '../../lib/error';
import {
  countUnread,
  createNotificationWithRecipients,
  findAudienceUserIds,
  findMyNotifications,
  findRecipientForUser,
  markAllRead,
  markRecipientRead,
  type RecipientWithNotification,
} from './notification.repository';
import type { BroadcastBody } from './notification.schema';

type PublicNotificationItem = {
  id: string;
  recipientId: string;
  notificationType: NotificationType;
  content: string | null;
  reservationId: string | null;
  status: NotificationStatus;
  createdAt: string;
};

const toPublicItem = (row: RecipientWithNotification): PublicNotificationItem => ({
  id: row.notification.id.toString(),
  recipientId: row.id.toString(),
  notificationType: row.notification.notificationType,
  content: row.notification.content,
  reservationId: row.notification.reservationId?.toString() ?? null,
  status: row.notificationStatus,
  createdAt: row.createdAt.toISOString(),
});

const listMyNotificationsService = async (
  userId: string,
  limit: number,
  cursor?: string,
  status?: NotificationStatus,
) => {
  const [{ data, nextCursor }, unreadCount] = await Promise.all([
    findMyNotifications(userId, limit, cursor, status),
    countUnread(userId),
  ]);

  return {
    data: data.map(toPublicItem),
    nextCursor,
    unreadCount,
  };
};

const markNotificationReadService = async (userId: string, notificationId: number) => {
  const recipient = await findRecipientForUser(notificationId, userId);
  if (!recipient) {
    throw new AppError('알림을 찾을 수 없습니다.', 404, 'NOTIFICATION_NOT_FOUND');
  }

  if (recipient.notificationStatus === 'READ') {
    return toPublicItem(recipient);
  }

  const updated = await markRecipientRead(recipient.id);
  return toPublicItem(updated);
};

const markAllNotificationsReadService = async (userId: string) => {
  const updatedCount = await markAllRead(userId);
  return { updatedCount };
};

type CreateNotificationParams = {
  notificationType: NotificationType;
  content?: string | null;
  reservationId?: number | null;
  receiverIds: string[];
};

/** 도메인 이벤트(예약 확정 등)에서 호출. REST 밖에서도 사용. */
const createNotificationService = async (
  params: CreateNotificationParams,
): Promise<Notification | null> => {
  if (params.receiverIds.length === 0) {
    return null;
  }

  return createNotificationWithRecipients({
    notificationType: params.notificationType,
    content: params.content,
    reservationId: params.reservationId,
    receiverIds: params.receiverIds,
  });
};

const broadcastNotificationService = async (body: BroadcastBody) => {
  const receiverIds = await findAudienceUserIds(body.audience);
  if (receiverIds.length === 0) {
    throw new AppError('공지 대상 사용자가 없습니다.', 400, 'NOTIFICATION_AUDIENCE_EMPTY');
  }

  const notification = await createNotificationWithRecipients({
    notificationType: 'GENERAL',
    content: body.content,
    receiverIds,
  });

  if (!notification) {
    throw new AppError('공지 대상 사용자가 없습니다.', 400, 'NOTIFICATION_AUDIENCE_EMPTY');
  }

  return {
    id: notification.id.toString(),
    notificationType: notification.notificationType,
    content: notification.content,
    recipientCount: receiverIds.length,
    createdAt: notification.createdAt.toISOString(),
  };
};

export {
  listMyNotificationsService,
  markNotificationReadService,
  markAllNotificationsReadService,
  createNotificationService,
  broadcastNotificationService,
};
export type { PublicNotificationItem, CreateNotificationParams };

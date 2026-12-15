import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/error';
import {
  broadcastNotificationService,
  listMyNotificationsService,
  markAllNotificationsReadService,
  markNotificationReadService,
} from './notification.service';
import {
  broadcastBodySchema,
  notificationIdParamSchema,
  notificationListQuerySchema,
  parseWithZod,
} from './notification.schema';

const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user.id;
};

const getMyNotifications = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { limit, cursor, status } = parseWithZod(notificationListQuerySchema, req.query);
    const result = await listMyNotificationsService(userId, limit, cursor, status);
    res.status(200).json({
      success: true,
      code: 'NOTIFICATION_LIST_OK',
      message: '알림 목록을 불러왔습니다.',
      data: result.data,
      nextCursor: result.nextCursor,
      unreadCount: result.unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

const markNotificationRead = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(notificationIdParamSchema, req.params);
    const data = await markNotificationReadService(userId, id);
    res.status(200).json({
      success: true,
      code: 'NOTIFICATION_READ_OK',
      message: '알림을 읽음 처리했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const markAllNotificationsRead = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const data = await markAllNotificationsReadService(userId);
    res.status(200).json({
      success: true,
      code: 'NOTIFICATION_READ_ALL_OK',
      message: '모든 알림을 읽음 처리했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const broadcastNotification = async (req: Request, res: Response, next: NextFunction) => {
  try {
    requireUserId(req);
    const body = parseWithZod(broadcastBodySchema, req.body);
    const data = await broadcastNotificationService(body);
    res.status(201).json({
      success: true,
      code: 'NOTIFICATION_BROADCAST_OK',
      message: '공지를 발송했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  broadcastNotification,
};

import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/error';
import {
  cancelByClientService,
  cancelByDesignerService,
  createReservationService,
  getAvailableTimesService,
  getDesignerReservationsService,
  getMyReservationsService,
  getReservationByIdService,
  getReservationHistoryService,
  patchStatusService,
  rescheduleReservationService,
} from './reservation.service';
import {
  availableTimesQuerySchema,
  createReservationBodySchema,
  designerCancelBodySchema,
  designerIdParamSchema,
  parseWithZod,
  patchReservationStatusBodySchema,
  rescheduleReservationBodySchema,
  reservationIdParamSchema,
} from './reservation.schema';

const requireUser = (req: Request): { id: string; role: string } => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user;
};

const getAvailableTimes = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const query = parseWithZod(availableTimesQuerySchema, req.query);
    const data = await getAvailableTimesService(id, query);
    res.status(200).json({
      success: true,
      code: 'AVAILABLE_TIMES_OK',
      message: '예약 가능 시간을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const createReservation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const body = parseWithZod(createReservationBodySchema, req.body);
    const data = await createReservationService(user.id, body);
    res.status(201).json({
      success: true,
      code: 'RESERVATION_CREATED',
      message: '예약이 확정되었습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getMyReservations = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const data = await getMyReservationsService(user.id);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_LIST_OK',
      message: '내 예약을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getDesignerReservations = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await getDesignerReservationsService(id, user.id);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_RESERVATION_LIST_OK',
      message: '디자이너 예약을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getReservationById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const data = await getReservationByIdService(id, user);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_GET_OK',
      message: '예약을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getReservationHistory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const data = await getReservationHistoryService(id, user);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_HISTORY_OK',
      message: '예약 상태 이력을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const cancelReservation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const data = await cancelByClientService(id, user.id);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_CANCELED',
      message: '예약을 취소했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const designerCancelReservation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const body = parseWithZod(designerCancelBodySchema, req.body ?? {});
    const data = await cancelByDesignerService(id, user.id, body.reason);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_CANCELED',
      message: '디자이너가 예약을 취소했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const patchReservationStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const body = parseWithZod(patchReservationStatusBodySchema, req.body);
    const data = await patchStatusService(id, user.id, body.status, body.reason);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_STATUS_UPDATED',
      message: '예약 상태를 변경했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const rescheduleReservation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = requireUser(req);
    const { id } = parseWithZod(reservationIdParamSchema, req.params);
    const body = parseWithZod(rescheduleReservationBodySchema, req.body);
    const data = await rescheduleReservationService(id, user.id, body.startAt);
    res.status(200).json({
      success: true,
      code: 'RESERVATION_UPDATED',
      message: '예약 시간을 변경했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export {
  createReservation,
  getMyReservations,
  getDesignerReservations,
  getAvailableTimes,
  getReservationById,
  getReservationHistory,
  cancelReservation,
  designerCancelReservation,
  patchReservationStatus,
  rescheduleReservation,
};

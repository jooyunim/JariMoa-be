import type { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/error';
import {
  getDesignerListService,
  getDesignerByIdService,
  getWeeklySchedulesService,
  getScheduleExceptionsService,
  createDesignerService,
  updateDesignerService,
  getMyDesignerService,
  updateDesignerStatusService,
  deleteDesignerService,
  putWeeklySchedulesService,
  putScheduleExceptionsService,
  createCalendarBlockService,
  deleteCalendarBlockService,
} from './designer.service';
import {
  calendarBlockIdParamSchema,
  createCalendarBlockBodySchema,
  createDesignerBodySchema,
  designerIdParamSchema,
  designerListQuerySchema,
  parseWithZod,
  putScheduleExceptionsBodySchema,
  putWeeklySchedulesBodySchema,
  scheduleExceptionsQuerySchema,
  updateDesignerBodySchema,
  updateDesignerStatusBodySchema,
} from './designer.schema';

const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user.id;
};

const requireActor = (req: Request): { userId: string; role: Role } => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return { userId: req.user.id, role: req.user.role };
};

const getDesignerList = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { limit, cursor, q, regionSido, regionSigungu } = parseWithZod(
      designerListQuerySchema,
      req.query,
    );
    const { data, nextCursor, totalCount } = await getDesignerListService(limit, cursor, {
      q,
      regionSido,
      regionSigungu,
    });
    res.status(200).json({
      success: true,
      code: 'DESIGNER_LIST_OK',
      message: '디자이너 목록을 불러왔습니다.',
      data,
      nextCursor,
      totalCount,
    });
  } catch (error) {
    next(error);
  }
};

const getDesignerById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await getDesignerByIdService(id);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_GET_OK',
      message: '디자이너 정보를 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const toRegionFields = (body: { regionSido?: string | null; regionSigungu?: string | null }) => {
  if (body.regionSido === undefined || body.regionSigungu === undefined) {
    return undefined;
  }
  return {
    regionSido: body.regionSido,
    regionSigungu: body.regionSigungu,
  };
};

const createDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const body = parseWithZod(createDesignerBodySchema, req.body);
    const data = await createDesignerService(userId, body.nickname, toRegionFields(body));
    res.status(201).json({
      success: true,
      code: 'DESIGNER_CREATED',
      message: '디자이너를 등록했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const updateDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actor = requireActor(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(updateDesignerBodySchema, req.body);
    const data = await updateDesignerService(id, actor, body);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_UPDATED',
      message: '디자이너 정보를 수정했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getMyDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const data = await getMyDesignerService(userId);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_ME_OK',
      message: '내 디자이너 정보를 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const updateDesignerStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(updateDesignerStatusBodySchema, req.body);
    const data = await updateDesignerStatusService(id, userId, body);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_STATUS_UPDATED',
      message: '디자이너 활동 상태를 변경했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const deleteDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actor = requireActor(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await deleteDesignerService(id, actor);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_DELETED',
      message: '디자이너를 삭제했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getWeeklySchedules = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await getWeeklySchedulesService(id);
    res.status(200).json({
      success: true,
      code: 'WEEKLY_SCHEDULES_OK',
      message: '주간 영업시간을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getScheduleExceptions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const query = parseWithZod(scheduleExceptionsQuerySchema, req.query);
    const data = await getScheduleExceptionsService(id, query);
    res.status(200).json({
      success: true,
      code: 'SCHEDULE_EXCEPTIONS_OK',
      message: '스케줄 예외를 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const putWeeklySchedules = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(putWeeklySchedulesBodySchema, req.body);
    const data = await putWeeklySchedulesService(id, userId, body);
    res.status(200).json({
      success: true,
      code: 'WEEKLY_SCHEDULES_UPDATED',
      message: '주간 영업시간을 저장하고 슬롯을 동기화했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const putScheduleExceptions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(putScheduleExceptionsBodySchema, req.body);
    const data = await putScheduleExceptionsService(id, userId, body);
    res.status(200).json({
      success: true,
      code: 'SCHEDULE_EXCEPTIONS_UPDATED',
      message: '스케줄 예외를 저장하고 슬롯을 동기화했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const postCalendarBlock = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(createCalendarBlockBodySchema, req.body);
    const data = await createCalendarBlockService(id, userId, body);
    res.status(201).json({
      success: true,
      code: 'CALENDAR_BLOCK_CREATED',
      message: '캘린더 차단을 등록했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const removeCalendarBlock = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id, blockId } = parseWithZod(calendarBlockIdParamSchema, req.params);
    const data = await deleteCalendarBlockService(id, blockId, userId);
    res.status(200).json({
      success: true,
      code: 'CALENDAR_BLOCK_DELETED',
      message: '캘린더 차단을 해제했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export {
  getDesignerList,
  getDesignerById,
  getWeeklySchedules,
  getScheduleExceptions,
  createDesigner,
  updateDesigner,
  getMyDesigner,
  updateDesignerStatus,
  deleteDesigner,
  putWeeklySchedules,
  putScheduleExceptions,
  postCalendarBlock,
  removeCalendarBlock,
};

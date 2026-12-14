import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/error';
import {
  createServiceForDesignerService,
  deleteServiceService,
  listServicesByDesignerService,
  updateServiceService,
} from './service.service';
import {
  createServiceBodySchema,
  designerIdParamSchema,
  parseWithZod,
  serviceIdParamSchema,
  updateServiceBodySchema,
} from './service.schema';

const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user.id;
};

const listServicesByDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await listServicesByDesignerService(id);
    res.status(200).json({
      success: true,
      code: 'SERVICE_LIST_OK',
      message: '시술 목록을 불러왔습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const createServiceForDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const body = parseWithZod(createServiceBodySchema, req.body);
    const data = await createServiceForDesignerService(id, userId, body);
    res.status(201).json({
      success: true,
      code: 'SERVICE_CREATED',
      message: '시술을 등록했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const updateService = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(serviceIdParamSchema, req.params);
    const body = parseWithZod(updateServiceBodySchema, req.body);
    const data = await updateServiceService(id, userId, body);
    res.status(200).json({
      success: true,
      code: 'SERVICE_UPDATED',
      message: '시술을 수정했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const removeService = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const { id } = parseWithZod(serviceIdParamSchema, req.params);
    const data = await deleteServiceService(id, userId);
    res.status(200).json({
      success: true,
      code: 'SERVICE_DELETED',
      message: '시술을 삭제했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

export { listServicesByDesigner, createServiceForDesigner, updateService, removeService };

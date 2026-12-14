import { NextFunction, Request, Response } from 'express';
import {
  getDesignerListService,
  getDesignerByIdService,
  createDesignerService,
  updateDesignerService,
  deleteDesignerService,
} from './designer.service';
import {
  createDesignerBodySchema,
  designerIdParamSchema,
  designerListQuerySchema,
  parseWithZod,
  updateDesignerBodySchema,
} from './designer.schema';

const getDesignerList = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { limit, cursor } = parseWithZod(designerListQuerySchema, req.query);
    const { data, nextCursor } = await getDesignerListService(limit, cursor);
    res.status(200).json({
      success: true,
      code: 'DESIGNER_LIST_OK',
      message: '디자이너 목록을 불러왔습니다.',
      data,
      nextCursor,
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

const createDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { nickname } = parseWithZod(createDesignerBodySchema, req.body);
    const data = await createDesignerService(nickname);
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
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const { nickname } = parseWithZod(updateDesignerBodySchema, req.body);
    const data = await updateDesignerService(id, nickname);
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

const deleteDesigner = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = parseWithZod(designerIdParamSchema, req.params);
    const data = await deleteDesignerService(id);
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

export { getDesignerList, getDesignerById, createDesigner, updateDesigner, deleteDesigner };

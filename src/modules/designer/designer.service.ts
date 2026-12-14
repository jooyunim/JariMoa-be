import { AppError } from '../../lib/error';
import {
  findDesignerList,
  findDesignerById,
  createDesigner,
  updateDesigner,
  deleteDesigner,
} from './designer.repository';

const getDesignerListService = async (limit: number, cursor?: string) => {
  return await findDesignerList(limit, cursor);
};

const getDesignerByIdService = async (id: number) => {
  const designer = await findDesignerById(id);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }

  return designer;
};

const createDesignerService = async (nickname: string) => {
  return await createDesigner(nickname);
};

const updateDesignerService = async (id: number, nickname: string) => {
  const designer = await findDesignerById(id);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }

  return await updateDesigner(id, nickname);
};

const deleteDesignerService = async (id: number) => {
  const designer = await findDesignerById(id);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }

  return await deleteDesigner(id);
};

export {
  getDesignerListService,
  getDesignerByIdService,
  createDesignerService,
  updateDesignerService,
  deleteDesignerService,
};

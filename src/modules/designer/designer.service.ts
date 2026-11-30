import { AppError } from '../../lib/error';
import { findDesignerList, findDesignerById } from './designer.repository';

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

export { getDesignerListService, getDesignerByIdService };

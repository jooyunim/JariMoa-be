import type { Service } from '@prisma/client';
import { AppError } from '../../lib/error';
import {
  createService,
  findDesignerById,
  findServiceById,
  findServicesByDesignerId,
  softDeleteService,
  updateService,
} from './service.repository';
import { findPublicDesignerById } from '../designer/designer.repository';
import type { CreateServiceBody, UpdateServiceBody } from './service.schema';

type PublicService = Omit<Service, 'id' | 'designerId'> & {
  id: string;
  designerId: string;
};

const toPublicService = (row: Service): PublicService => ({
  ...row,
  id: row.id.toString(),
  designerId: row.designerId.toString(),
});

const assertDesignerExists = async (designerId: number) => {
  const designer = await findDesignerById(designerId);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  return designer;
};

const assertDesignerOwnedByUser = async (designerId: number, userId: string) => {
  const designer = await assertDesignerExists(designerId);
  if (designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  return designer;
};

const listServicesByDesignerService = async (designerId: number) => {
  // 고객 공개 조회: 활동 중지·정지·탈퇴 디자이너는 없는 디자이너와 같은 404 ([OD-15](docs/OPEN-DECISIONS.md))
  if (!(await findPublicDesignerById(designerId))) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  const rows = await findServicesByDesignerId(designerId);
  return rows.map(toPublicService);
};

const createServiceForDesignerService = async (
  designerId: number,
  userId: string,
  body: CreateServiceBody,
) => {
  await assertDesignerOwnedByUser(designerId, userId);
  const created = await createService({
    designerId,
    name: body.name,
    price: body.price,
    durationMinutes: body.durationMinutes,
  });
  return toPublicService(created);
};

const updateServiceService = async (serviceId: number, userId: string, body: UpdateServiceBody) => {
  const existing = await findServiceById(serviceId);
  if (!existing) {
    throw new AppError('시술을 찾을 수 없습니다.', 404, 'SERVICE_NOT_FOUND');
  }

  await assertDesignerOwnedByUser(Number(existing.designerId), userId);

  const updated = await updateService(serviceId, {
    ...(body.name !== undefined && { name: body.name }),
    ...(body.price !== undefined && { price: body.price }),
    ...(body.durationMinutes !== undefined && { durationMinutes: body.durationMinutes }),
  });
  return toPublicService(updated);
};

const deleteServiceService = async (serviceId: number, userId: string) => {
  const existing = await findServiceById(serviceId);
  if (!existing) {
    throw new AppError('시술을 찾을 수 없습니다.', 404, 'SERVICE_NOT_FOUND');
  }

  await assertDesignerOwnedByUser(Number(existing.designerId), userId);

  const deleted = await softDeleteService(serviceId);
  return toPublicService(deleted);
};

export {
  listServicesByDesignerService,
  createServiceForDesignerService,
  updateServiceService,
  deleteServiceService,
};

import type { Prisma } from '@prisma/client';
import prisma from '../../lib/prisma';

const findDesignerById = (id: number) =>
  prisma.designer.findUnique({
    where: { id: BigInt(id) },
  });

const findServicesByDesignerId = (designerId: number) =>
  prisma.service.findMany({
    where: { designerId: BigInt(designerId), deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

const findServiceById = (id: number) =>
  prisma.service.findFirst({
    where: { id: BigInt(id), deletedAt: null },
  });

const createService = (data: {
  designerId: number;
  name: string;
  price: number;
  durationMinutes: number;
}) =>
  prisma.service.create({
    data: {
      designerId: BigInt(data.designerId),
      name: data.name,
      price: data.price,
      durationMinutes: data.durationMinutes,
    },
  });

const updateService = (id: number, data: Prisma.ServiceUpdateInput) =>
  prisma.service.update({
    where: { id: BigInt(id) },
    data,
  });

const softDeleteService = (id: number) =>
  prisma.service.update({
    where: { id: BigInt(id) },
    data: { deletedAt: new Date() },
  });

export {
  findDesignerById,
  findServicesByDesignerId,
  findServiceById,
  createService,
  updateService,
  softDeleteService,
};

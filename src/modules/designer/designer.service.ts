import type {
  CalendarBlock,
  Designer,
  Role,
  ScheduleException,
  WeeklySchedule,
} from '@prisma/client';
import { AppError } from '../../lib/error';
import {
  findDesignerList,
  findDesignerById,
  createDesigner,
  updateDesigner,
  deleteDesigner,
  replaceWeeklySchedules,
  upsertScheduleExceptions,
  createCalendarBlock,
  deleteCalendarBlock,
} from './designer.repository';
import type {
  CreateCalendarBlockBody,
  PutScheduleExceptionsBody,
  PutWeeklySchedulesBody,
} from './designer.schema';

type Actor = {
  userId: string;
  role: Role;
};

type PublicDesigner = Omit<Designer, 'id'> & {
  id: string;
  minPrice: number | null;
};

type PublicWeeklySchedule = Omit<WeeklySchedule, 'id' | 'designerId'> & {
  id: string;
  designerId: string;
};

type PublicScheduleException = Omit<ScheduleException, 'id' | 'designerId'> & {
  id: string;
  designerId: string;
};

type PublicCalendarBlock = Omit<CalendarBlock, 'id' | 'designerId'> & {
  id: string;
  designerId: string;
};

const toPublicDesigner = (designer: Designer, minPrice: number | null = null): PublicDesigner => ({
  ...designer,
  id: designer.id.toString(),
  minPrice,
});

const toPublicWeeklySchedule = (row: WeeklySchedule): PublicWeeklySchedule => ({
  ...row,
  id: row.id.toString(),
  designerId: row.designerId.toString(),
});

const toPublicScheduleException = (row: ScheduleException): PublicScheduleException => ({
  ...row,
  id: row.id.toString(),
  designerId: row.designerId.toString(),
});

const toPublicCalendarBlock = (row: CalendarBlock): PublicCalendarBlock => ({
  ...row,
  id: row.id.toString(),
  designerId: row.designerId.toString(),
});

type DesignerListFilter = {
  q?: string;
  regionSido?: string;
  regionSigungu?: string;
};

type DesignerRegionFields = {
  regionSido: string | null;
  regionSigungu: string | null;
};

const getDesignerListService = async (
  limit: number,
  cursor?: string,
  filter: DesignerListFilter = {},
) => {
  const { data, nextCursor, totalCount } = await findDesignerList(limit, cursor, filter);
  return {
    data: data.map(({ minPrice, ...designer }) => toPublicDesigner(designer, minPrice)),
    nextCursor,
    totalCount,
  };
};

const getDesignerByIdService = async (id: number) => {
  const designer = await findDesignerById(id);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }

  return toPublicDesigner(designer);
};

const assertDesignerOwnedByUser = async (designerId: number, userId: string) => {
  const designer = await findDesignerById(designerId);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  if (designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  return designer;
};

const assertDesignerWritableByActor = async (designerId: number, actor: Actor) => {
  const designer = await findDesignerById(designerId);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  if (actor.role === 'ADMIN') {
    return designer;
  }
  if (designer.userId !== actor.userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  return designer;
};

const createDesignerService = async (
  userId: string,
  nickname: string,
  region?: DesignerRegionFields,
) => {
  const designer = await createDesigner(userId, nickname, region);
  return toPublicDesigner(designer);
};

const updateDesignerService = async (
  id: number,
  actor: Actor,
  nickname: string,
  region?: DesignerRegionFields,
) => {
  await assertDesignerWritableByActor(id, actor);
  const updated = await updateDesigner(id, nickname, region);
  return toPublicDesigner(updated);
};

const deleteDesignerService = async (id: number, actor: Actor) => {
  await assertDesignerWritableByActor(id, actor);
  const deleted = await deleteDesigner(id);
  return toPublicDesigner(deleted);
};

const putWeeklySchedulesService = async (
  designerId: number,
  userId: string,
  body: PutWeeklySchedulesBody,
) => {
  await assertDesignerOwnedByUser(designerId, userId);
  const rows = await replaceWeeklySchedules(designerId, body.schedules);
  return rows.map(toPublicWeeklySchedule);
};

const putScheduleExceptionsService = async (
  designerId: number,
  userId: string,
  body: PutScheduleExceptionsBody,
) => {
  await assertDesignerOwnedByUser(designerId, userId);
  const rows = await upsertScheduleExceptions(designerId, body.exceptions);
  return rows.map(toPublicScheduleException);
};

const createCalendarBlockService = async (
  designerId: number,
  userId: string,
  body: CreateCalendarBlockBody,
) => {
  await assertDesignerOwnedByUser(designerId, userId);
  const block = await createCalendarBlock(designerId, {
    type: body.type,
    startAt: new Date(body.startAt),
    endAt: new Date(body.endAt),
    memo: body.memo,
  });
  return toPublicCalendarBlock(block);
};

const deleteCalendarBlockService = async (designerId: number, blockId: number, userId: string) => {
  await assertDesignerOwnedByUser(designerId, userId);
  const block = await deleteCalendarBlock(designerId, blockId);
  return toPublicCalendarBlock(block);
};

export {
  getDesignerListService,
  getDesignerByIdService,
  createDesignerService,
  updateDesignerService,
  deleteDesignerService,
  putWeeklySchedulesService,
  putScheduleExceptionsService,
  createCalendarBlockService,
  deleteCalendarBlockService,
};

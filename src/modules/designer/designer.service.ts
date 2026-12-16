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
  UpdateDesignerBody,
} from './designer.schema';

type Actor = {
  userId: string;
  role: Role;
};

type PublicDesigner = Omit<Designer, 'id'> & { id: string };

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

const toPublicDesigner = (designer: Designer): PublicDesigner => ({
  ...designer,
  id: designer.id.toString(),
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

const getDesignerListService = async (limit: number, cursor?: string) => {
  const { data, nextCursor } = await findDesignerList(limit, cursor);
  return {
    data: data.map(toPublicDesigner),
    nextCursor,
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

const createDesignerService = async (userId: string, nickname: string) => {
  const designer = await createDesigner(userId, nickname);
  return toPublicDesigner(designer);
};

const updateDesignerService = async (id: number, actor: Actor, body: UpdateDesignerBody) => {
  const current = await assertDesignerWritableByActor(id, actor);

  const nextPolicy = body.cancelPolicy ?? current.cancelPolicy;
  const data: {
    nickname?: string;
    cancelPolicy?: UpdateDesignerBody['cancelPolicy'];
    cancelBeforeDays?: number | null;
    cancelNotice?: string | null;
  } = {};

  if (body.nickname !== undefined) {
    data.nickname = body.nickname;
  }

  if (
    body.cancelPolicy !== undefined ||
    body.cancelBeforeDays !== undefined ||
    body.cancelNotice !== undefined
  ) {
    if (body.cancelPolicy !== undefined) {
      data.cancelPolicy = body.cancelPolicy;
    }

    if (nextPolicy === 'BEFORE_DAYS') {
      const days =
        body.cancelBeforeDays !== undefined ? body.cancelBeforeDays : current.cancelBeforeDays;
      if (days == null) {
        throw new AppError(
          'BEFORE_DAYS는 cancelBeforeDays가 필요합니다.',
          400,
          'VALIDATION_FAILED',
        );
      }
      data.cancelBeforeDays = days;
    } else {
      if (body.cancelBeforeDays != null) {
        throw new AppError(
          'cancelBeforeDays는 BEFORE_DAYS에서만 사용할 수 있습니다.',
          400,
          'VALIDATION_FAILED',
        );
      }
      data.cancelBeforeDays = null;
    }

    if (body.cancelNotice !== undefined) {
      data.cancelNotice = body.cancelNotice;
    }
  }

  const updated = await updateDesigner(id, data);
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

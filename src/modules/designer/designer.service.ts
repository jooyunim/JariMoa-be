import type {
  CalendarBlock,
  Designer,
  Role,
  ScheduleException,
  WeeklySchedule,
} from '@prisma/client';
import { AppError } from '../../lib/error';
import {
  addKstDays,
  getKstYmd,
  kstYmdToDateOnly,
  parseDateOnlyToKstYmd,
  SLOT_HORIZON_DAYS,
} from '../../lib/kst';
import { formatTimeOfDay, timeDateToParts } from '../../lib/time-of-day';
import {
  findDesignerList,
  findDesignerById,
  findPublicDesignerById,
  createDesigner,
  updateDesigner,
  deleteDesigner,
  findWeeklySchedulesByDesignerId,
  findScheduleExceptionsByDesignerId,
  replaceWeeklySchedules,
  upsertScheduleExceptions,
  createCalendarBlock,
  deleteCalendarBlock,
} from './designer.repository';
import { CANCEL_BEFORE_DAYS_MAX } from './designer.schema';
import type {
  CreateCalendarBlockBody,
  PutScheduleExceptionsBody,
  PutWeeklySchedulesBody,
  UpdateDesignerBody,
  ScheduleExceptionsQuery,
} from './designer.schema';

type Actor = {
  userId: string;
  role: Role;
};

type PublicDesigner = Omit<Designer, 'id'> & {
  id: string;
  minPrice: number | null;
};

type PublicWeeklySchedule = {
  id: string;
  designerId: string;
  weekday: number;
  startTime: string;
  endTime: string;
};

type PublicScheduleException = {
  id: string;
  designerId: string;
  date: string;
  type: ScheduleException['type'];
  startTime: string | null;
  endTime: string | null;
  memo: string | null;
};

type PublicCalendarBlock = Omit<CalendarBlock, 'id' | 'designerId'> & {
  id: string;
  designerId: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SCHEDULE_EXCEPTION_MAX_RANGE_DAYS = 366;

const formatStoredTime = (value: Date): string => {
  const parts = timeDateToParts(value);
  return formatTimeOfDay(parts.hour, parts.minute);
};

const formatDateOnly = (value: Date): string => {
  const ymd = parseDateOnlyToKstYmd(value);
  return `${String(ymd.year).padStart(4, '0')}-${String(ymd.month).padStart(2, '0')}-${String(ymd.day).padStart(2, '0')}`;
};

const parseYmdParam = (value: string): Date => {
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) {
    throw new AppError('date는 YYYY-MM-DD 형식이어야 합니다.', 400, 'VALIDATION_FAILED');
  }
  return kstYmdToDateOnly(y, m, d);
};

const toPublicDesigner = (designer: Designer, minPrice: number | null = null): PublicDesigner => ({
  ...designer,
  id: designer.id.toString(),
  minPrice,
});

const toPublicWeeklySchedule = (row: WeeklySchedule): PublicWeeklySchedule => ({
  id: row.id.toString(),
  designerId: row.designerId.toString(),
  weekday: row.weekday,
  startTime: formatStoredTime(row.startTime),
  endTime: formatStoredTime(row.endTime),
});

const toPublicScheduleException = (row: ScheduleException): PublicScheduleException => ({
  id: row.id.toString(),
  designerId: row.designerId.toString(),
  date: formatDateOnly(row.date),
  type: row.type,
  startTime: row.startTime ? formatStoredTime(row.startTime) : null,
  endTime: row.endTime ? formatStoredTime(row.endTime) : null,
  memo: row.memo,
});

const toPublicCalendarBlock = (row: CalendarBlock): PublicCalendarBlock => ({
  ...row,
  id: row.id.toString(),
  designerId: row.designerId.toString(),
});

const assertDesignerReadable = async (designerId: number) => {
  const designer = await findDesignerById(designerId);
  if (!designer || designer.deletedAt) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  return designer;
};

/** 고객 공개 조회. 활동 중지·정지·탈퇴도 없는 디자이너와 같은 404로 응답한다. */
const assertDesignerPublic = async (designerId: number) => {
  const designer = await findPublicDesignerById(designerId);
  if (!designer) {
    throw new AppError('디자이너를 찾을 수 없습니다.', 404, 'DESIGNER_NOT_FOUND');
  }
  return designer;
};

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
  const designer = await assertDesignerPublic(id);
  return toPublicDesigner(designer);
};

const getWeeklySchedulesService = async (designerId: number) => {
  await assertDesignerPublic(designerId);
  const rows = await findWeeklySchedulesByDesignerId(designerId);
  return rows.map(toPublicWeeklySchedule);
};

const getScheduleExceptionsService = async (
  designerId: number,
  query: ScheduleExceptionsQuery = {},
) => {
  await assertDesignerPublic(designerId);

  const today = getKstYmd(new Date());
  const todayDateOnly = kstYmdToDateOnly(today.year, today.month, today.day);

  // 한쪽만 오면 빠진 쪽을 보낸 값 기준으로 채운다 (to = from + 58일).
  const from = query.from ? parseYmdParam(query.from) : todayDateOnly;
  const to = query.to ? parseYmdParam(query.to) : addKstDays(from, SLOT_HORIZON_DAYS);

  // `to`만 보냈는데 오늘보다 이전이면 빈 결과 대신 400으로 알린다.
  if (from.getTime() > to.getTime()) {
    throw new AppError('from은 to보다 이후일 수 없습니다.', 400, 'VALIDATION_FAILED');
  }

  // 공개 API라 한 번에 조회할 수 있는 기간을 제한한다 ([OD-14](docs/OPEN-DECISIONS.md)).
  if (to.getTime() - from.getTime() > SCHEDULE_EXCEPTION_MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(
      `조회 기간은 최대 ${String(SCHEDULE_EXCEPTION_MAX_RANGE_DAYS)}일입니다.`,
      400,
      'VALIDATION_FAILED',
    );
  }

  const rows = await findScheduleExceptionsByDesignerId(designerId, { from, to });
  return rows.map(toPublicScheduleException);
};

const assertDesignerOwnedByUser = async (designerId: number, userId: string) => {
  const designer = await assertDesignerReadable(designerId);
  if (designer.userId !== userId) {
    throw new AppError('권한이 없습니다.', 403, 'FORBIDDEN');
  }
  return designer;
};

const assertDesignerWritableByActor = async (designerId: number, actor: Actor) => {
  const designer = await assertDesignerReadable(designerId);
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

const updateDesignerService = async (id: number, actor: Actor, body: UpdateDesignerBody) => {
  const current = await assertDesignerWritableByActor(id, actor);

  const data: {
    nickname?: string;
    regionSido?: string | null;
    regionSigungu?: string | null;
    cancelPolicy?: UpdateDesignerBody['cancelPolicy'];
    cancelBeforeDays?: number | null;
    cancelNotice?: string | null;
  } = {};

  if (body.nickname !== undefined) {
    data.nickname = body.nickname;
  }

  // 지역은 쌍으로만 온다(스키마 검증). 둘 다 null이면 지역 해제.
  if (body.regionSido !== undefined && body.regionSigungu !== undefined) {
    data.regionSido = body.regionSido;
    data.regionSigungu = body.regionSigungu;
  }

  // 정책·기한을 건드리는 요청만 둘을 **항상 쌍으로** 쓴다. 동시에 다른 PATCH가 들어와도
  // (마지막 쓰기가 이기더라도) `BEFORE_DAYS` + `null` 같은 깨진 조합이 저장되지 않는다.
  // `cancelNotice`만 보내는 요청은 정책·기한을 다시 쓰지 않는다.
  if (body.cancelPolicy !== undefined || body.cancelBeforeDays !== undefined) {
    const nextPolicy = body.cancelPolicy ?? current.cancelPolicy;
    data.cancelPolicy = nextPolicy;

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
      // body 값은 스키마가 검사한다. 저장된 값을 이어 쓸 때도 범위(OD-14)를 다시 확인한다.
      if (days < 1 || days > CANCEL_BEFORE_DAYS_MAX) {
        throw new AppError(
          `cancelBeforeDays는 1~${String(CANCEL_BEFORE_DAYS_MAX)}일이어야 합니다. 기한을 다시 선택해 주세요.`,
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
  }

  if (body.cancelNotice !== undefined) {
    data.cancelNotice = body.cancelNotice;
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
  getWeeklySchedulesService,
  getScheduleExceptionsService,
  createDesignerService,
  updateDesignerService,
  deleteDesignerService,
  putWeeklySchedulesService,
  putScheduleExceptionsService,
  createCalendarBlockService,
  deleteCalendarBlockService,
};

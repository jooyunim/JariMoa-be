import { AppError } from './error';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

type TimeOfDay = { hour: number; minute: number };

const parseTimeOfDay = (value: string): TimeOfDay => {
  const match = TIME_RE.exec(value);
  if (!match) {
    throw new AppError('시각은 HH:mm 형식이어야 합니다.', 400, 'VALIDATION_FAILED');
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
};

/** Prisma `@db.Time` → 시·분 (UTC 성분으로 저장하는 관례) */
const timeDateToParts = (value: Date): TimeOfDay => ({
  hour: value.getUTCHours(),
  minute: value.getUTCMinutes(),
});

const timePartsToDate = (hour: number, minute: number): Date =>
  new Date(Date.UTC(1970, 0, 1, hour, minute, 0, 0));

const formatTimeOfDay = (hour: number, minute: number): string =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

export { parseTimeOfDay, timeDateToParts, timePartsToDate, formatTimeOfDay };
export type { TimeOfDay };

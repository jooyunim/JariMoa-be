/** Asia/Seoul (UTC+9, DST 없음) */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const SLOT_HORIZON_DAYS = 58;

type KstYmd = { year: number; month: number; day: number };

const getKstYmd = (date: Date): KstYmd => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    throw new Error('KST 날짜 변환에 실패했습니다.');
  }

  return { year, month, day };
};

/** 해당 KST 캘린더일의 00:00 (절대시각 UTC Date) */
const startOfKstDay = (date: Date): Date => {
  const { year, month, day } = getKstYmd(date);
  return kstWallToUtc(year, month, day, 0, 0);
};

const addKstDays = (kstDayStart: Date, days: number): Date =>
  new Date(kstDayStart.getTime() + days * 24 * 60 * 60 * 1000);

/** KST 벽시계 → UTC Date */
const kstWallToUtc = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date => new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0) - KST_OFFSET_MS);

/** Prisma `@db.Date`용 — 캘린더일 UTC midnight */
const kstYmdToDateOnly = (year: number, month: number, day: number): Date =>
  new Date(Date.UTC(year, month - 1, day));

const parseDateOnlyToKstYmd = (dateOnly: Date): KstYmd => ({
  year: dateOnly.getUTCFullYear(),
  month: dateOnly.getUTCMonth() + 1,
  day: dateOnly.getUTCDate(),
});

/** KST 요일 0=일 … 6=토 */
const getKstWeekday = (date: Date): number => {
  const { year, month, day } = getKstYmd(date);
  // UTC noon trick 없이: 해당 KST 정오의 UTC 시각으로 요일 계산
  const utc = kstWallToUtc(year, month, day, 12, 0);
  return utc.getUTCDay();
};

const addMinutes = (date: Date, minutes: number): Date =>
  new Date(date.getTime() + minutes * 60 * 1000);

/** 다음 KST 시각 (시:분) — 이미 지났으면 다음날 */
const nextKstDateTime = (now: Date, hour: number, minute: number): Date => {
  const { year, month, day } = getKstYmd(now);
  let target = kstWallToUtc(year, month, day, hour, minute);
  if (target.getTime() <= now.getTime()) {
    target = addKstDays(startOfKstDay(now), 1);
    const ymd = getKstYmd(target);
    target = kstWallToUtc(ymd.year, ymd.month, ymd.day, hour, minute);
  }
  return target;
};

export {
  SLOT_HORIZON_DAYS,
  getKstYmd,
  startOfKstDay,
  addKstDays,
  kstWallToUtc,
  kstYmdToDateOnly,
  parseDateOnlyToKstYmd,
  getKstWeekday,
  addMinutes,
  nextKstDateTime,
};
export type { KstYmd };

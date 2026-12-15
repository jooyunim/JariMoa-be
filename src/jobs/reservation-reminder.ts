import prisma from '../lib/prisma';
import { addMinutes, getKstYmd, kstWallToUtc, startOfKstDay, addKstDays } from '../lib/kst';
import { tryCreateReservationReminder } from '../modules/notification/notification.repository';

const JOB_NAME = 'reservation-reminder';
const REMINDER_LEAD_MINUTES = 24 * 60;
const REMINDER_WINDOW_MINUTES = 60;
/** 장애·재시작으로 밀린 구간 보충 상한 (시간) */
const MAX_CATCH_UP_HOURS = 48;
const REMINDER_CONTENT = '예약 24시간 전입니다.';

/** 다음 KST 정시 (이미 정시면 다음 시간) */
const nextKstHour = (now: Date): Date => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    throw new Error('KST 시각 변환에 실패했습니다.');
  }

  const { year, month, day } = getKstYmd(now);
  let target = kstWallToUtc(year, month, day, hour, 0);
  if (minute > 0 || target.getTime() <= now.getTime()) {
    if (hour >= 23) {
      const nextDay = addKstDays(startOfKstDay(now), 1);
      const ymd = getKstYmd(nextDay);
      target = kstWallToUtc(ymd.year, ymd.month, ymd.day, 0, 0);
    } else {
      target = kstWallToUtc(year, month, day, hour + 1, 0);
    }
  }
  return target;
};

const getWatermark = async (): Promise<Date | null> => {
  const row = await prisma.jobWatermark.findUnique({
    where: { jobName: JOB_NAME },
    select: { watermark: true },
  });
  return row?.watermark ?? null;
};

const setWatermark = async (watermark: Date): Promise<void> => {
  await prisma.jobWatermark.upsert({
    where: { jobName: JOB_NAME },
    create: { jobName: JOB_NAME, watermark },
    update: { watermark },
  });
};

/**
 * 워터마크(직전 성공 구간의 exclusive end)와 현재 시각으로 조회 구간을 잡는다.
 * 실패·재시작으로 빈 구간이 있으면 [watermark, now+25h)를 보충하고, REMINDER 멱등으로 중복을 막는다.
 */
const resolveReminderWindow = (
  now: Date,
  watermark: Date | null,
): { windowStart: Date; windowEnd: Date } => {
  const windowEnd = addMinutes(now, REMINDER_LEAD_MINUTES + REMINDER_WINDOW_MINUTES);
  const nominalStart = addMinutes(now, REMINDER_LEAD_MINUTES);
  const minStart = addMinutes(windowEnd, -(MAX_CATCH_UP_HOURS * 60));

  if (!watermark) {
    return { windowStart: nominalStart, windowEnd };
  }

  if (watermark.getTime() >= windowEnd.getTime()) {
    return { windowStart: windowEnd, windowEnd };
  }

  const windowStart = watermark.getTime() < minStart.getTime() ? minStart : watermark;
  return { windowStart, windowEnd };
};

/**
 * now 기준 명목 [+24h, +25h) + 미처리 구간 보충 후 RESERVED에 REMINDER 발송.
 * 매시 정각·기동 시 실행. 동일 reservationId + REMINDER가 있으면 스킵 (멱등).
 * 전체 성공 시에만 워터마크를 windowEnd로 갱신한다.
 */
const runReservationReminderJob = async (now: Date = new Date()): Promise<void> => {
  const watermark = await getWatermark();
  const { windowStart, windowEnd } = resolveReminderWindow(now, watermark);

  if (windowStart.getTime() >= windowEnd.getTime()) {
    console.log(
      `[reservation-reminder] skip empty window watermark=${watermark?.toISOString() ?? 'null'} now=${now.toISOString()}`,
    );
    return;
  }

  const reservations = await prisma.reservation.findMany({
    where: {
      deletedAt: null,
      reservationStatus: 'RESERVED',
      startAt: {
        gte: windowStart,
        lt: windowEnd,
      },
    },
    select: {
      id: true,
    },
    orderBy: { startAt: 'asc' },
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const reservation of reservations) {
    try {
      const result = await tryCreateReservationReminder({
        reservationId: reservation.id,
        windowStart,
        windowEnd,
        content: REMINDER_CONTENT,
      });
      if (result === 'sent') {
        sent += 1;
      } else {
        skipped += 1;
      }
    } catch (error: unknown) {
      failed += 1;
      console.error(`[reservation-reminder] failed reservationId=${String(reservation.id)}`, error);
    }
  }

  if (failed === 0) {
    await setWatermark(windowEnd);
  }

  console.log(
    `[reservation-reminder] candidates=${String(reservations.length)} sent=${String(sent)} skipped=${String(skipped)} failed=${String(failed)} window=[${windowStart.toISOString()}, ${windowEnd.toISOString()}) watermarkUpdated=${String(failed === 0)}`,
  );
};

const scheduleReservationReminderJob = (): void => {
  const scheduleNext = () => {
    const now = new Date();
    const next = nextKstHour(now);
    const delay = Math.max(next.getTime() - now.getTime(), 1000);

    setTimeout(() => {
      void runReservationReminderJob()
        .catch((error: unknown) => {
          console.error('[reservation-reminder] failed', error);
        })
        .finally(() => {
          scheduleNext();
        });
    }, delay);

    console.log(`[reservation-reminder] next run at ${next.toISOString()} (KST hour)`);
  };

  void runReservationReminderJob()
    .catch((error: unknown) => {
      console.error('[reservation-reminder] startup run failed', error);
    })
    .finally(() => {
      scheduleNext();
    });
};

export { runReservationReminderJob, scheduleReservationReminderJob };

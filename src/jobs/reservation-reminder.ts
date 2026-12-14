import prisma from '../lib/prisma';
import { addMinutes, getKstYmd, kstWallToUtc, startOfKstDay, addKstDays } from '../lib/kst';
import { createNotificationService } from '../modules/notification/notification.service';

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

/**
 * now 기준 [+24h, +25h) 구간의 RESERVED에 REMINDER 발송.
 * 매시 정각 실행 시 예약 시작 ~24시간 전에 한 번 발송.
 * 동일 reservationId + REMINDER가 있으면 스킵 (멱등).
 */
const runReservationReminderJob = async (now: Date = new Date()): Promise<void> => {
  const windowStart = addMinutes(now, 24 * 60);
  const windowEnd = addMinutes(now, 25 * 60);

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
      userId: true,
      startAt: true,
    },
    orderBy: { startAt: 'asc' },
  });

  let sent = 0;
  let skipped = 0;

  for (const reservation of reservations) {
    const existing = await prisma.notification.findFirst({
      where: {
        reservationId: reservation.id,
        notificationType: 'REMINDER',
      },
      select: { id: true },
    });

    if (existing) {
      skipped += 1;
      continue;
    }

    try {
      await createNotificationService({
        notificationType: 'REMINDER',
        content: '예약 24시간 전입니다.',
        reservationId: Number(reservation.id),
        receiverIds: [reservation.userId],
      });
      sent += 1;
    } catch (error: unknown) {
      console.error(`[reservation-reminder] failed reservationId=${String(reservation.id)}`, error);
    }
  }

  console.log(
    `[reservation-reminder] candidates=${String(reservations.length)} sent=${String(sent)} skipped=${String(skipped)} window=[${windowStart.toISOString()}, ${windowEnd.toISOString()})`,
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

  scheduleNext();
};

export { runReservationReminderJob, scheduleReservationReminderJob };

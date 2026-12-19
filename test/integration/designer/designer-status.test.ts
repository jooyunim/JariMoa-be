import type { Designer, User } from '@prisma/client';
import { z } from 'zod';
import {
  addKstDays,
  getKstWeekday,
  getKstYmd,
  kstWallToUtc,
  startOfKstDay,
} from '../../../src/lib/kst';
import { createTestClient } from '../../helpers/app';
import { authCookie } from '../../helpers/auth';
import { prisma } from '../../helpers/db';
import { createDesigner, createUser } from '../../helpers/factories';
import { parseFailure, parseSuccess } from '../../helpers/http';

// [OD-15](docs/OPEN-DECISIONS.md): 디자이너 본인 활동 중지(INACTIVE) 전환과 본인 프로필 조회.

const HOUR_MS = 60 * 60 * 1000;

/** 30분 격자에 맞춘 시각 (지금 기준 offset 시간 뒤, 정각). */
const hoursFromNow = (hours: number): Date => {
  const date = new Date(Date.now() + hours * HOUR_MS);
  date.setUTCMinutes(0, 0, 0);
  return date;
};

/** 30분 시술 1건을 RESERVED로 만들고 슬롯 1칸을 점유시킨다. */
const createReservedReservation = async (params: {
  designer: Designer;
  client: User;
  startAt: Date;
}) => {
  const service = await prisma.service.create({
    data: {
      designerId: params.designer.id,
      name: '커트',
      price: 20000,
      durationMinutes: 30,
    },
  });
  const endAt = new Date(params.startAt.getTime() + 30 * 60 * 1000);
  const reservation = await prisma.reservation.create({
    data: {
      userId: params.client.id,
      designerId: params.designer.id,
      serviceId: service.id,
      startAt: params.startAt,
      endAt,
      reservationStatus: 'RESERVED',
      priceSnapshot: service.price,
    },
  });
  await prisma.slot.create({
    data: {
      designerId: params.designer.id,
      startAt: params.startAt,
      endAt,
      status: 'RESERVED',
      reservationId: reservation.id,
    },
  });
  return reservation;
};

const designerDataSchema = z.object({ id: z.string(), status: z.string() });
const statusDataSchema = z.object({
  designer: designerDataSchema,
  canceledReservationCount: z.number(),
});

describe('GET /designers/me', () => {
  it('INACTIVE여도 본인 프로필을 돌려준다', async () => {
    const { user, designer } = await createDesigner({ status: 'INACTIVE' });

    const res = await createTestClient().get('/designers/me').set('Cookie', authCookie(user));

    expect(res.status).toBe(200);
    const body = parseSuccess(res, designerDataSchema);
    expect(body.data).toEqual({ id: designer.id.toString(), status: 'INACTIVE' });
  });

  it('프로필이 없거나 삭제됐으면 404 DESIGNER_NOT_FOUND', async () => {
    const noProfile = await createUser({ role: 'DESIGNER' });
    const { user: deletedOwner } = await createDesigner({ deletedAt: new Date() });

    for (const user of [noProfile, deletedOwner]) {
      const res = await createTestClient().get('/designers/me').set('Cookie', authCookie(user));
      expect(res.status).toBe(404);
      expect(parseFailure(res).code).toBe('DESIGNER_NOT_FOUND');
    }
  });

  it('DESIGNER가 아니면 403, 비로그인은 401', async () => {
    const client = await createUser();

    const forbidden = await createTestClient()
      .get('/designers/me')
      .set('Cookie', authCookie(client));
    expect(forbidden.status).toBe(403);

    const anonymous = await createTestClient().get('/designers/me');
    expect(anonymous.status).toBe(401);
  });
});

describe('PATCH /designers/:id/status', () => {
  it('INACTIVE로 바꾸면 시작 전 RESERVED만 취소하고 슬롯 해제·이력·고객 알림을 남긴다', async () => {
    const { user, designer } = await createDesigner();
    const { designer: other } = await createDesigner();
    const client = await createUser();

    const upcoming = await createReservedReservation({
      designer,
      client,
      startAt: hoursFromNow(48),
    });
    const started = await createReservedReservation({
      designer,
      client,
      startAt: hoursFromNow(-2),
    });
    const otherDesigners = await createReservedReservation({
      designer: other,
      client,
      startAt: hoursFromNow(48),
    });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}/status`)
      .set('Cookie', authCookie(user))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(200);
    const body = parseSuccess(res, statusDataSchema);
    expect(body.code).toBe('DESIGNER_STATUS_UPDATED');
    expect(body.data.designer.status).toBe('INACTIVE');
    expect(body.data.canceledReservationCount).toBe(1);

    const statuses = await prisma.reservation.findMany({
      where: { id: { in: [upcoming.id, started.id, otherDesigners.id] } },
      select: { id: true, reservationStatus: true },
    });
    const statusById = new Map(statuses.map((r) => [r.id, r.reservationStatus]));
    expect(statusById.get(upcoming.id)).toBe('CANCELED');
    expect(statusById.get(started.id)).toBe('RESERVED');
    expect(statusById.get(otherDesigners.id)).toBe('RESERVED');

    // 취소한 예약의 슬롯은 더 이상 그 예약을 가리키지 않는다.
    expect(await prisma.slot.count({ where: { reservationId: upcoming.id } })).toBe(0);
    expect(await prisma.slot.count({ where: { reservationId: started.id } })).toBe(1);

    const history = await prisma.reservationStatusHistory.findMany({
      where: { reservationId: upcoming.id },
    });
    expect(history).toEqual([
      expect.objectContaining({
        fromStatus: 'RESERVED',
        toStatus: 'CANCELED',
        changedById: user.id,
        reason: '활동 중지',
      }),
    ]);

    const recipients = await prisma.notificationRecipient.findMany({
      include: { notification: true },
    });
    expect(recipients).toHaveLength(1);
    expect(recipients[0]?.receiverId).toBe(client.id);
    expect(recipients[0]?.notification.notificationType).toBe('CANCELED');
    expect(recipients[0]?.notification.reservationId).toBe(upcoming.id);
  });

  it('ACTIVE로 되돌려도 취소된 예약은 복구하지 않는다', async () => {
    const { user, designer } = await createDesigner();
    const client = await createUser();
    const upcoming = await createReservedReservation({
      designer,
      client,
      startAt: hoursFromNow(48),
    });
    const path = `/designers/${designer.id.toString()}/status`;

    await createTestClient()
      .patch(path)
      .set('Cookie', authCookie(user))
      .send({ status: 'INACTIVE' });
    const res = await createTestClient()
      .patch(path)
      .set('Cookie', authCookie(user))
      .send({ status: 'ACTIVE' });

    expect(res.status).toBe(200);
    const body = parseSuccess(res, statusDataSchema);
    expect(body.data.designer.status).toBe('ACTIVE');
    expect(body.data.canceledReservationCount).toBe(0);

    const row = await prisma.reservation.findUniqueOrThrow({ where: { id: upcoming.id } });
    expect(row.reservationStatus).toBe('CANCELED');
  });

  it('본인이 아니면 403, CLIENT는 403, status가 잘못되면 400', async () => {
    const { designer } = await createDesigner();
    const { user: otherDesignerUser } = await createDesigner();
    const client = await createUser();
    const path = `/designers/${designer.id.toString()}/status`;

    const notOwner = await createTestClient()
      .patch(path)
      .set('Cookie', authCookie(otherDesignerUser))
      .send({ status: 'INACTIVE' });
    expect(notOwner.status).toBe(403);
    expect(parseFailure(notOwner).code).toBe('FORBIDDEN');

    const asClient = await createTestClient()
      .patch(path)
      .set('Cookie', authCookie(client))
      .send({ status: 'INACTIVE' });
    expect(asClient.status).toBe(403);

    const invalid = await createTestClient()
      .patch(path)
      .set('Cookie', authCookie(otherDesignerUser))
      .send({ status: 'PAUSED' });
    expect(invalid.status).toBe(400);
    expect(parseFailure(invalid).code).toBe('VALIDATION_FAILED');

    const unchanged = await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } });
    expect(unchanged.status).toBe('ACTIVE');
  });

  it('삭제된 프로필은 404 DESIGNER_NOT_FOUND', async () => {
    const { user, designer } = await createDesigner({ deletedAt: new Date() });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}/status`)
      .set('Cookie', authCookie(user))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(404);
    expect(parseFailure(res).code).toBe('DESIGNER_NOT_FOUND');
  });
});

describe('PATCH /reservations/:id (INACTIVE 디자이너)', () => {
  it('취소 대상이 아니었던 예약도 활동 중지 디자이너로는 일정을 옮길 수 없다', async () => {
    const { designer } = await createDesigner({ status: 'INACTIVE' });
    const client = await createUser();
    const started = await createReservedReservation({
      designer,
      client,
      startAt: hoursFromNow(-2),
    });

    const res = await createTestClient()
      .patch(`/reservations/${started.id.toString()}`)
      .set('Cookie', authCookie(client))
      .send({ startAt: hoursFromNow(48).toISOString() });

    expect(res.status).toBe(404);
    expect(parseFailure(res).code).toBe('DESIGNER_NOT_AVAILABLE');
  });
});

describe('활동 중지 전환과 동시에 들어온 예약 요청', () => {
  /** 활동 중지 전환이 진행 중인 것처럼 디자이너 행을 FOR UPDATE로 잡아 둔다. */
  const holdDesignerLock = async (designerId: bigint) => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markLocked: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Designer" WHERE id = ${designerId} FOR UPDATE`;
        markLocked();
        await released;
      },
      { timeout: 20_000 },
    );
    await locked;
    return async () => {
      release();
      await holder;
    };
  };

  it('잠금을 3초 안에 얻지 못하면 500이 아니라 409 RESERVATION_TIME_CONFLICT', async () => {
    // 오늘(KST)+2일 10:00~13:00 영업, 30분 시술
    const dayStart = addKstDays(startOfKstDay(new Date()), 2);
    const { year, month, day } = getKstYmd(dayStart);
    const at = (hour: number) => kstWallToUtc(year, month, day, hour, 0);
    const { user, designer } = await createDesigner();
    const schedule = await createTestClient()
      .put(`/designers/${designer.id.toString()}/weekly-schedules`)
      .set('Cookie', authCookie(user))
      .send({
        schedules: [{ weekday: getKstWeekday(dayStart), startTime: '10:00', endTime: '13:00' }],
      });
    expect(schedule.status).toBe(200);
    const service = await prisma.service.create({
      data: { designerId: designer.id, name: '커트', price: 20000, durationMinutes: 30 },
    });
    const client = await createUser();
    const book = (startAt: Date) =>
      createTestClient()
        .post('/reservations')
        .set('Cookie', authCookie(client))
        .send({
          designerId: Number(designer.id),
          serviceId: Number(service.id),
          startAt: startAt.toISOString(),
        });
    const existing = await book(at(10));
    expect(existing.status).toBe(201);
    const { id: existingId } = parseSuccess(existing, z.object({ id: z.string() })).data;

    const releaseLock = await holdDesignerLock(designer.id);
    try {
      const created = await book(at(11));
      expect(created.status).toBe(409);
      expect(parseFailure(created).code).toBe('RESERVATION_TIME_CONFLICT');

      const rescheduled = await createTestClient()
        .patch(`/reservations/${existingId}`)
        .set('Cookie', authCookie(client))
        .send({ startAt: at(12).toISOString() });
      expect(rescheduled.status).toBe(409);
      expect(parseFailure(rescheduled).code).toBe('RESERVATION_TIME_CONFLICT');
    } finally {
      await releaseLock();
    }

    // 거절된 요청은 아무것도 남기지 않는다.
    const rows = await prisma.reservation.findMany({ where: { designerId: designer.id } });
    expect(rows.map((r) => r.startAt.toISOString())).toEqual([at(10).toISOString()]);
    const slots = await prisma.slot.findMany({
      where: { designerId: designer.id, startAt: { in: [at(11), at(12)] } },
    });
    expect(slots.map((slot) => slot.status)).toEqual(['AVAILABLE', 'AVAILABLE']);
  }, 20_000);
});

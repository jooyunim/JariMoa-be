import type { Designer, Service, User } from '@prisma/client';
import { z } from 'zod';
import {
  addKstDays,
  getKstWeekday,
  getKstYmd,
  kstWallToUtc,
  startOfKstDay,
} from '../../../src/lib/kst';
import { getAvailableTimesService } from '../../../src/modules/reservation/reservation.service';
import { createTestClient } from '../../helpers/app';
import { authCookie } from '../../helpers/auth';
import { prisma } from '../../helpers/db';
import { createDesigner, createUser } from '../../helpers/factories';
import { parseFailure, parseSuccess } from '../../helpers/http';

// GET /designers/:id/available-times — 하루(KST) 예약 가능 시작 시각 (docs/API_SPEC.md)

const timesDataSchema = z.object({
  date: z.string(),
  serviceId: z.string(),
  durationMinutes: z.number(),
  times: z.array(
    z.object({
      time: z.string(),
      startAt: z.string(),
      endAt: z.string(),
      available: z.boolean(),
    }),
  ),
});

/** 오늘(KST)부터 offset일 뒤의 날짜 정보. */
const kstDay = (offsetDays: number) => {
  const dayStart = addKstDays(startOfKstDay(new Date()), offsetDays);
  const { year, month, day } = getKstYmd(dayStart);
  const ymd = `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const at = (hour: number, minute = 0) => kstWallToUtc(year, month, day, hour, minute);
  return { dayStart, ymd, weekday: getKstWeekday(dayStart), at };
};

/** 영업시간 10:00~endTime(해당 요일)과 60분 시술을 가진 디자이너. 영업시간 저장 시 Slot도 만들어진다. */
const setupDesigner = async (weekday: number, endTime = '13:00') => {
  const { user, designer } = await createDesigner();
  const service = await prisma.service.create({
    data: { designerId: designer.id, name: '커트', price: 20000, durationMinutes: 60 },
  });
  const res = await createTestClient()
    .put(`/designers/${designer.id.toString()}/weekly-schedules`)
    .set('Cookie', authCookie(user))
    .send({ schedules: [{ weekday, startTime: '10:00', endTime }] });
  expect(res.status).toBe(200);
  return { user, designer, service };
};

const getTimes = (designer: Designer, service: Service, date: string) =>
  createTestClient().get(
    `/designers/${designer.id.toString()}/available-times?date=${date}&serviceId=${service.id.toString()}`,
  );

const availabilityByTime = (data: Pick<z.infer<typeof timesDataSchema>, 'times'>) =>
  Object.fromEntries(data.times.map((t) => [t.time, t.available]));

const reserve = async (client: User, designer: Designer, service: Service, startAt: Date) => {
  const res = await createTestClient()
    .post('/reservations')
    .set('Cookie', authCookie(client))
    .send({
      designerId: Number(designer.id),
      serviceId: Number(service.id),
      startAt: startAt.toISOString(),
    });
  expect(res.status).toBe(201);
};

describe('GET /designers/:id/available-times', () => {
  it('영업시간 안에 시술 전체가 들어가는 30분 단위 시작 시각을 돌려준다', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);

    const res = await getTimes(designer, service, day.ymd);

    expect(res.status).toBe(200);
    const body = parseSuccess(res, timesDataSchema);
    expect(body.code).toBe('AVAILABLE_TIMES_OK');
    expect(body.data.date).toBe(day.ymd);
    expect(body.data.serviceId).toBe(service.id.toString());
    expect(body.data.durationMinutes).toBe(60);
    // 60분 시술은 12:00 시작이 마지막 (13:00 종료)
    expect(body.data.times).toEqual([
      {
        time: '10:00',
        startAt: day.at(10).toISOString(),
        endAt: day.at(11).toISOString(),
        available: true,
      },
      {
        time: '10:30',
        startAt: day.at(10, 30).toISOString(),
        endAt: day.at(11, 30).toISOString(),
        available: true,
      },
      {
        time: '11:00',
        startAt: day.at(11).toISOString(),
        endAt: day.at(12).toISOString(),
        available: true,
      },
      {
        time: '11:30',
        startAt: day.at(11, 30).toISOString(),
        endAt: day.at(12, 30).toISOString(),
        available: true,
      },
      {
        time: '12:00',
        startAt: day.at(12).toISOString(),
        endAt: day.at(13).toISOString(),
        available: true,
      },
    ]);
  });

  it('다른 예약이 점유한 칸과 겹치는 시작 시각은 available=false', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);
    await reserve(await createUser(), designer, service, day.at(11));

    const res = await getTimes(designer, service, day.ymd);

    expect(availabilityByTime(parseSuccess(res, timesDataSchema).data)).toEqual({
      '10:00': true,
      '10:30': false,
      '11:00': false,
      '11:30': false,
      '12:00': true,
    });
  });

  it('CalendarBlock과 겹치는 시작 시각은 available=false', async () => {
    const day = kstDay(2);
    const { user, designer, service } = await setupDesigner(day.weekday);
    const block = await createTestClient()
      .post(`/designers/${designer.id.toString()}/calendar-blocks`)
      .set('Cookie', authCookie(user))
      .send({
        type: 'TIME_OFF',
        startAt: day.at(12).toISOString(),
        endAt: day.at(12, 30).toISOString(),
      });
    expect(block.status).toBe(201);

    const res = await getTimes(designer, service, day.ymd);

    expect(availabilityByTime(parseSuccess(res, timesDataSchema).data)).toEqual({
      '10:00': true,
      '10:30': true,
      '11:00': true,
      '11:30': false,
      '12:00': false,
    });
  });

  it('휴무일(예외 CLOSED)이면 빈 목록', async () => {
    const day = kstDay(2);
    const { user, designer, service } = await setupDesigner(day.weekday);
    const closed = await createTestClient()
      .put(`/designers/${designer.id.toString()}/schedule-exceptions`)
      .set('Cookie', authCookie(user))
      .send({ exceptions: [{ date: day.ymd, type: 'CLOSED' }] });
    expect(closed.status).toBe(200);

    const res = await getTimes(designer, service, day.ymd);

    expect(parseSuccess(res, timesDataSchema).data.times).toEqual([]);
  });

  it('시작 30분 전이 지난 시각은 available=false (예약 생성과 같은 마감)', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);

    // 그날 10:40에 조회했다고 가정: 11:00 시작은 마감(10:30)이 지났고 11:30 시작은 아직 가능
    const data = await getAvailableTimesService(
      Number(designer.id),
      { date: day.ymd, serviceId: Number(service.id) },
      day.at(10, 40),
    );

    expect(availabilityByTime(data)).toEqual({
      '10:00': false,
      '10:30': false,
      '11:00': false,
      '11:30': true,
      '12:00': true,
    });
  });

  it('available=true인 시각은 예약 생성에 성공하고, false인 시각은 거절된다', async () => {
    const day = kstDay(2);
    const { user, designer, service } = await setupDesigner(day.weekday, '15:00');
    // 10:00~11:00 기존 예약, 12:30~13:00 차단 → 가능/불가 시각이 섞이게 만든다.
    await reserve(await createUser(), designer, service, day.at(10));
    const block = await createTestClient()
      .post(`/designers/${designer.id.toString()}/calendar-blocks`)
      .set('Cookie', authCookie(user))
      .send({
        type: 'TIME_OFF',
        startAt: day.at(12, 30).toISOString(),
        endAt: day.at(13).toISOString(),
      });
    expect(block.status).toBe(201);

    const { times } = parseSuccess(
      await getTimes(designer, service, day.ymd),
      timesDataSchema,
    ).data;
    expect(availabilityByTime({ times })).toEqual({
      '10:00': false,
      '10:30': false,
      '11:00': true,
      '11:30': true, // 11:30~12:30은 차단(12:30~)과 맞닿을 뿐 겹치지 않는다
      '12:00': false,
      '12:30': false,
      '13:00': true,
      '13:30': true,
      '14:00': true,
    });

    const client = await createUser();
    for (const { time, startAt, available } of times) {
      const res = await createTestClient()
        .post('/reservations')
        .set('Cookie', authCookie(client))
        .send({ designerId: Number(designer.id), serviceId: Number(service.id), startAt });

      if (available) {
        expect({ time, status: res.status }).toEqual({ time, status: 201 });
        // 다음 시각 확인에 영향이 없도록 바로 취소해 슬롯을 되돌린다.
        const { id } = parseSuccess(res, z.object({ id: z.string() })).data;
        const cancel = await createTestClient()
          .post(`/reservations/${id}/cancel`)
          .set('Cookie', authCookie(client));
        expect(cancel.status).toBe(200);
      } else {
        expect({ time, created: res.status === 201 }).toEqual({ time, created: false });
        expect(['RESERVATION_TIME_CONFLICT', 'OUTSIDE_BUSINESS_HOURS']).toContain(
          parseFailure(res).code,
        );
      }
    }

    // 확인용 예약을 모두 취소했으므로 조회 결과도 처음과 같다.
    const after = parseSuccess(await getTimes(designer, service, day.ymd), timesDataSchema).data;
    expect(after.times).toEqual(times);
  });

  it('활동 중지 디자이너는 404 DESIGNER_NOT_FOUND', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);
    await prisma.designer.update({ where: { id: designer.id }, data: { status: 'INACTIVE' } });

    const res = await getTimes(designer, service, day.ymd);

    expect(res.status).toBe(404);
    expect(parseFailure(res).code).toBe('DESIGNER_NOT_FOUND');
  });

  it('다른 디자이너의 시술이나 삭제된 시술은 404 SERVICE_NOT_FOUND', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);
    const { designer: other } = await createDesigner();
    const othersService = await prisma.service.create({
      data: { designerId: other.id, name: '펌', price: 50000, durationMinutes: 60 },
    });
    const deleted = await prisma.service.update({
      where: { id: service.id },
      data: { deletedAt: new Date() },
    });

    for (const target of [othersService, deleted]) {
      const res = await getTimes(designer, target, day.ymd);
      expect(res.status).toBe(404);
      expect(parseFailure(res).code).toBe('SERVICE_NOT_FOUND');
    }
  });

  it('예약 가능 범위(D+0~D+55) 밖 날짜는 400 RESERVATION_OUT_OF_RANGE', async () => {
    const { designer, service } = await setupDesigner(kstDay(2).weekday);

    for (const offset of [-1, 56]) {
      const res = await getTimes(designer, service, kstDay(offset).ymd);
      expect(res.status).toBe(400);
      expect(parseFailure(res).code).toBe('RESERVATION_OUT_OF_RANGE');
    }
  });

  it('date·serviceId가 없거나 잘못되면 400 VALIDATION_FAILED', async () => {
    const day = kstDay(2);
    const { designer, service } = await setupDesigner(day.weekday);
    const base = `/designers/${designer.id.toString()}/available-times`;

    for (const query of [
      `?serviceId=${service.id.toString()}`,
      `?date=${day.ymd}`,
      `?date=2026-02-30&serviceId=${service.id.toString()}`,
      `?date=20261219&serviceId=${service.id.toString()}`,
      `?date=${day.ymd}&serviceId=abc`,
    ]) {
      const res = await createTestClient().get(`${base}${query}`);
      expect({ query, status: res.status }).toEqual({ query, status: 400 });
      expect(parseFailure(res).code).toBe('VALIDATION_FAILED');
    }
  });
});

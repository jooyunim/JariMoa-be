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
import { parseSuccess } from '../../helpers/http';

// 예약 응답에 FE 표시용 매장 정보(designer)·고객 이름(client)이 담기는지 (docs/API_SPEC.md §3)

const reservationSchema = z.object({
  id: z.string(),
  reservationStatus: z.string(),
  service: z.object({ name: z.string(), durationMinutes: z.number() }),
  designer: z.object({
    id: z.string(),
    nickname: z.string(),
    workplaceName: z.string().nullable(),
    regionSido: z.string().nullable(),
    regionSigungu: z.string().nullable(),
    address: z.string().nullable(),
  }),
  client: z.object({ name: z.string() }).strict(),
});

const setup = async () => {
  const dayStart = addKstDays(startOfKstDay(new Date()), 2);
  const { year, month, day } = getKstYmd(dayStart);
  const { user: designerUser, designer } = await createDesigner({
    workplaceName: '어반헤어 스튜디오',
    regionSido: '서울특별시',
    regionSigungu: '강남구',
    address: '테헤란로 1',
  });
  const service = await prisma.service.create({
    data: { designerId: designer.id, name: '커트', price: 20000, durationMinutes: 60 },
  });
  const scheduleRes = await createTestClient()
    .put(`/designers/${designer.id.toString()}/weekly-schedules`)
    .set('Cookie', authCookie(designerUser))
    .send({
      schedules: [{ weekday: getKstWeekday(dayStart), startTime: '10:00', endTime: '13:00' }],
    });
  expect(scheduleRes.status).toBe(200);

  const client = await createUser({ name: '박지후' });
  const createRes = await createTestClient()
    .post('/reservations')
    .set('Cookie', authCookie(client))
    .send({
      designerId: Number(designer.id),
      serviceId: Number(service.id),
      startAt: kstWallToUtc(year, month, day, 11, 0).toISOString(),
    });
  expect(createRes.status).toBe(201);
  const created = parseSuccess(createRes, reservationSchema).data;
  return { designerUser, designer, client, created };
};

describe('예약 응답 표시 정보', () => {
  it('생성 응답에 매장 정보와 고객 이름이 담긴다', async () => {
    const { created } = await setup();

    expect(created.designer).toMatchObject({
      workplaceName: '어반헤어 스튜디오',
      regionSido: '서울특별시',
      regionSigungu: '강남구',
      address: '테헤란로 1',
    });
    expect(created.client).toEqual({ name: '박지후' });
  });

  it('GET /reservations/me 와 GET /reservations/:id 에도 같은 정보가 담긴다', async () => {
    const { client, created } = await setup();

    const listRes = await createTestClient()
      .get('/reservations/me')
      .set('Cookie', authCookie(client));
    expect(listRes.status).toBe(200);
    const list = parseSuccess(listRes, z.array(reservationSchema)).data;
    expect(list).toHaveLength(1);
    expect(list[0]?.designer.workplaceName).toBe('어반헤어 스튜디오');

    const detailRes = await createTestClient()
      .get(`/reservations/${created.id}`)
      .set('Cookie', authCookie(client));
    expect(detailRes.status).toBe(200);
    const detail = parseSuccess(detailRes, reservationSchema).data;
    expect(detail.designer.regionSigungu).toBe('강남구');
  });

  it('디자이너 예약 목록에 고객 이름만 담기고 연락처는 담기지 않는다', async () => {
    const { designerUser, designer } = await setup();

    const res = await createTestClient()
      .get(`/designers/${designer.id.toString()}/reservations`)
      .set('Cookie', authCookie(designerUser));
    expect(res.status).toBe(200);
    // strict 스키마: client에 name 외 필드(email·phoneNumber 등)가 있으면 실패한다.
    const list = parseSuccess(res, z.array(reservationSchema)).data;
    expect(list[0]?.client).toEqual({ name: '박지후' });
  });
});

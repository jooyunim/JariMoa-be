import { z } from 'zod';
import { createTestClient } from '../../helpers/app';
import { authCookie } from '../../helpers/auth';
import { createDesigner, createUser } from '../../helpers/factories';
import { parseFailure } from '../../helpers/http';

// [OD-15](docs/OPEN-DECISIONS.md): 활동 중지(INACTIVE)·정지·탈퇴 디자이너는 고객 화면에서 없는 디자이너로 다룬다.

const listBodySchema = z.object({
  data: z.array(z.object({ id: z.string() })),
  totalCount: z.number(),
});

const createHiddenDesigners = async () => {
  const { designer: inactive } = await createDesigner({ status: 'INACTIVE' });
  const { designer: suspended } = await createDesigner({
    user: await createUser({ role: 'DESIGNER', suspendedAt: new Date() }),
  });
  const { designer: withdrawn } = await createDesigner({
    user: await createUser({ role: 'DESIGNER', deletedAt: new Date() }),
  });
  return [
    ['INACTIVE', inactive.id.toString()],
    ['정지', suspended.id.toString()],
    ['탈퇴', withdrawn.id.toString()],
  ] as const;
};

describe('GET /designers', () => {
  it('목록과 totalCount에서 INACTIVE·정지·탈퇴 디자이너를 뺀다', async () => {
    const { designer: active } = await createDesigner();
    await createHiddenDesigners();

    const res = await createTestClient().get('/designers?limit=20');

    expect(res.status).toBe(200);
    const body = listBodySchema.parse(res.body);
    expect(body.data.map((d) => d.id)).toEqual([active.id.toString()]);
    expect(body.totalCount).toBe(1);
  });
});

describe('디자이너 공개 상세·하위 조회', () => {
  const publicPaths = (id: string) => [
    `/designers/${id}`,
    `/designers/${id}/services`,
    `/designers/${id}/weekly-schedules`,
    `/designers/${id}/schedule-exceptions`,
  ];

  it('INACTIVE·정지·탈퇴 디자이너는 404 DESIGNER_NOT_FOUND', async () => {
    const hidden = await createHiddenDesigners();

    for (const [label, id] of hidden) {
      for (const path of publicPaths(id)) {
        const res = await createTestClient().get(path);
        expect({ label, path, status: res.status }).toEqual({ label, path, status: 404 });
        expect(parseFailure(res).code).toBe('DESIGNER_NOT_FOUND');
      }
    }
  });

  it('ACTIVE 디자이너는 200', async () => {
    const { designer } = await createDesigner();

    for (const path of publicPaths(designer.id.toString())) {
      const res = await createTestClient().get(path);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
    }
  });
});

describe('본인 관리 API', () => {
  it('INACTIVE여도 본인은 프로필을 수정할 수 있다', async () => {
    const { user, designer } = await createDesigner({ status: 'INACTIVE' });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send({ nickname: '새 닉네임' });

    expect(res.status).toBe(200);
  });
});

describe('POST /reservations', () => {
  const postReservation = async (designerId: string) => {
    const client = await createUser({ role: 'CLIENT' });
    return createTestClient()
      .post('/reservations')
      .set('Cookie', authCookie(client))
      .send({ designerId, serviceId: 999999, startAt: '2030-01-01T01:00:00.000Z' });
  };

  it('INACTIVE·정지·탈퇴 디자이너는 404 DESIGNER_NOT_AVAILABLE', async () => {
    const hidden = await createHiddenDesigners();

    for (const [label, id] of hidden) {
      const res = await postReservation(id);
      expect({ label, status: res.status }).toEqual({ label, status: 404 });
      expect(parseFailure(res).code).toBe('DESIGNER_NOT_AVAILABLE');
    }
  });

  it('ACTIVE 디자이너는 디자이너 검사를 통과한다 (다음 단계인 시술 검사에서 실패)', async () => {
    const { designer } = await createDesigner();

    const res = await postReservation(designer.id.toString());

    expect(res.status).toBe(404);
    expect(parseFailure(res).code).toBe('SERVICE_NOT_FOUND');
  });
});

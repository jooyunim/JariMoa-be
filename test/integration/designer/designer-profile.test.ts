import { z } from 'zod';
import * as designerRepository from '../../../src/modules/designer/designer.repository';
import { createTestClient } from '../../helpers/app';
import { authCookie } from '../../helpers/auth';
import { prisma } from '../../helpers/db';
import { createDesigner } from '../../helpers/factories';
import { parseFailure, parseSuccess } from '../../helpers/http';

const publicDesignerSchema = z.object({
  id: z.string(),
  userId: z.string(),
  nickname: z.string(),
  cancelPolicy: z.string(),
});

describe('GET /designers/:id', () => {
  it('공개 프로필을 반환한다', async () => {
    const { designer } = await createDesigner({ nickname: '소연' });

    const res = await createTestClient().get(`/designers/${designer.id.toString()}`);

    expect(res.status).toBe(200);
    const body = parseSuccess(res, publicDesignerSchema);
    expect(body.code).toBe('DESIGNER_GET_OK');
    expect(body.data).toMatchObject({
      id: designer.id.toString(),
      nickname: '소연',
      cancelPolicy: 'ALWAYS',
    });
  });

  it('soft delete된 디자이너는 404 DESIGNER_NOT_FOUND', async () => {
    const { designer } = await createDesigner({ deletedAt: new Date() });

    const res = await createTestClient().get(`/designers/${designer.id.toString()}`);

    expect(res.status).toBe(404);
    expect(parseFailure(res).code).toBe('DESIGNER_NOT_FOUND');
  });
});

describe('PATCH /designers/:id', () => {
  it('로그인하지 않으면 401 UNAUTHORIZED', async () => {
    const { designer } = await createDesigner();

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .send({ nickname: '새 닉네임' });

    expect(res.status).toBe(401);
    expect(parseFailure(res).code).toBe('UNAUTHORIZED');
  });

  it('다른 디자이너의 프로필은 403 FORBIDDEN', async () => {
    const { designer } = await createDesigner();
    const { user: otherUser } = await createDesigner();

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(otherUser))
      .send({ nickname: '새 닉네임' });

    expect(res.status).toBe(403);
    expect(parseFailure(res).code).toBe('FORBIDDEN');
  });

  it('본인은 닉네임을 수정할 수 있다', async () => {
    const { user, designer } = await createDesigner({ nickname: '이전 닉네임' });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send({ nickname: '새 닉네임' });

    expect(res.status).toBe(200);
    expect(parseSuccess(res, publicDesignerSchema).data.nickname).toBe('새 닉네임');

    const saved = await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } });
    expect(saved.nickname).toBe('새 닉네임');
  });

  // 부분 수정: 지역(#12)과 취소 정책(#15)을 각각 단독으로 보낼 수 있다.
  it('취소 정책만 보내도 저장된다 (닉네임·지역은 그대로)', async () => {
    const { user, designer } = await createDesigner({
      nickname: '그대로',
      regionSido: '서울특별시',
      regionSigungu: '강남구',
    });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send({ cancelPolicy: 'BEFORE_DAYS', cancelBeforeDays: 3 });

    expect(res.status).toBe(200);
    const saved = await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } });
    expect(saved).toMatchObject({
      nickname: '그대로',
      regionSido: '서울특별시',
      regionSigungu: '강남구',
      cancelPolicy: 'BEFORE_DAYS',
      cancelBeforeDays: 3,
    });
  });

  it('지역 쌍만 보내도 저장되고, 둘 다 null이면 해제된다', async () => {
    const { user, designer } = await createDesigner();
    const patch = (body: object) =>
      createTestClient()
        .patch(`/designers/${designer.id.toString()}`)
        .set('Cookie', authCookie(user))
        .send(body);

    expect((await patch({ regionSido: '인천광역시', regionSigungu: '영종구' })).status).toBe(200);
    expect(await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } })).toMatchObject({
      regionSido: '인천광역시',
      regionSigungu: '영종구',
    });

    expect((await patch({ regionSido: null, regionSigungu: null })).status).toBe(200);
    expect(await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } })).toMatchObject({
      regionSido: null,
      regionSigungu: null,
    });
  });

  it.each([
    ['빈 body', {}],
    ['지역 한쪽만', { regionSido: '서울특별시' }],
    ['허용 목록에 없는 지역', { regionSido: '인천광역시', regionSigungu: '서구' }],
    ['BEFORE_DAYS인데 기한 없음', { cancelPolicy: 'BEFORE_DAYS' }],
    ['기한 15일 (범위 1~14 초과)', { cancelPolicy: 'BEFORE_DAYS', cancelBeforeDays: 15 }],
    ['기한이 Int 범위 초과', { cancelPolicy: 'BEFORE_DAYS', cancelBeforeDays: 3_000_000_000 }],
  ])('%s → 400 VALIDATION_FAILED', async (_label, body) => {
    const { user, designer } = await createDesigner();

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send(body);

    expect(res.status).toBe(400);
    expect(parseFailure(res).code).toBe('VALIDATION_FAILED');
  });

  it('cancelNotice만 보내면 정책·기한은 다시 쓰지 않는다 (동시 요청 시 오래된 값으로 덮어쓰기 방지)', async () => {
    const { user, designer } = await createDesigner({
      cancelPolicy: 'BEFORE_DAYS',
      cancelBeforeDays: 3,
    });
    const updateSpy = jest.spyOn(designerRepository, 'updateDesigner');

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send({ cancelNotice: '당일 취소는 연락 주세요' });

    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(Number(designer.id), {
      cancelNotice: '당일 취소는 연락 주세요',
    });
    updateSpy.mockRestore();
  });

  it('이전 상한으로 저장된 범위 밖 기한(30일)을 이어 쓰려 하면 400 (OD-14)', async () => {
    const { user, designer } = await createDesigner({
      cancelPolicy: 'ALWAYS',
      cancelBeforeDays: 30,
    });

    const res = await createTestClient()
      .patch(`/designers/${designer.id.toString()}`)
      .set('Cookie', authCookie(user))
      .send({ cancelPolicy: 'BEFORE_DAYS' });

    expect(res.status).toBe(400);
    expect(parseFailure(res).code).toBe('VALIDATION_FAILED');
    const saved = await prisma.designer.findUniqueOrThrow({ where: { id: designer.id } });
    expect(saved).toMatchObject({ cancelPolicy: 'ALWAYS', cancelBeforeDays: 30 });
  });
});

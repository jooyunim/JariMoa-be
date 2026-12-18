import type { Response } from 'supertest';
import { hashPassword } from '../../../src/lib/password';
import { createTestClient } from '../../helpers/app';
import { prisma } from '../../helpers/db';
import { createUser } from '../../helpers/factories';
import { parseFailure } from '../../helpers/http';

const PASSWORD = 'password1234!';

const setCookies = (res: Response): string[] => {
  const header: unknown = res.headers['set-cookie'];
  return Array.isArray(header) ? header.filter((v): v is string => typeof v === 'string') : [];
};

const EXPIRED = 'Expires=Thu, 01 Jan 1970';

const setCookiesNamed = (res: Response, name: string): string[] =>
  setCookies(res).filter((cookie) => cookie.startsWith(`${name}=`));

/** 값을 실제로 발급한 Set-Cookie (삭제용 빈 값 제외). */
const issuedCookie = (res: Response, name: string): string | undefined =>
  setCookiesNamed(res, name).find((cookie) => !cookie.includes(EXPIRED));

const cookieValue = (res: Response, name: string): string => {
  const cookie = issuedCookie(res, name);
  if (!cookie) {
    throw new Error(`${name} 쿠키가 없습니다.`);
  }
  return cookie.slice(name.length + 1).split(';')[0];
};

const login = async () => {
  const user = await createUser({ password: await hashPassword(PASSWORD) });
  const res = await createTestClient()
    .post('/auth/login')
    .send({ email: user.email, password: PASSWORD });
  expect(res.status).toBe(200);
  return { user, res };
};

const refreshWith = (refreshToken: string) =>
  createTestClient().post('/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`);

describe('refresh 쿠키 경로', () => {
  it('로그인·갱신 시 Path=/로 발급하고 예전 Path=/auth 쿠키는 지운다', async () => {
    const { res } = await login();

    for (const response of [res, await refreshWith(cookieValue(res, 'refresh_token'))]) {
      expect(response.status).toBe(200);
      expect(issuedCookie(response, 'refresh_token')).toMatch(/; Path=\/;.*HttpOnly/);
      const cleared = setCookiesNamed(response, 'refresh_token').filter((c) => c.includes(EXPIRED));
      expect(cleared).toEqual([expect.stringContaining('Path=/auth;')]);
    }
  });

  it('로그아웃 시 두 경로 모두 지운다', async () => {
    const { res } = await login();

    const logout = await createTestClient()
      .post('/auth/logout')
      .set('Cookie', [
        `access_token=${cookieValue(res, 'access_token')}`,
        `refresh_token=${cookieValue(res, 'refresh_token')}`,
      ]);

    expect(logout.status).toBe(200);
    const cleared = setCookiesNamed(logout, 'refresh_token');
    expect(cleared).toHaveLength(2);
    expect(cleared.every((c) => c.includes(EXPIRED))).toBe(true);
    expect(cleared.map((c) => /Path=([^;]+)/.exec(c)?.[1]).sort()).toEqual(['/', '/auth']);
  });
});

describe('POST /auth/refresh 로테이션 유예', () => {
  it('로테이션 직후 이전 refresh 토큰도 유예 시간 안에는 갱신된다', async () => {
    const { res } = await login();
    const original = cookieValue(res, 'refresh_token');

    const first = await refreshWith(original);
    const second = await refreshWith(original);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    // 두 응답 모두 쓸 수 있는 refresh 토큰을 받는다 (어느 쿠키가 마지막에 저장돼도 로그인 유지).
    expect((await refreshWith(cookieValue(first, 'refresh_token'))).status).toBe(200);
    expect((await refreshWith(cookieValue(second, 'refresh_token'))).status).toBe(200);
  });

  it('유예 시간이 지난 이전 refresh 토큰은 401', async () => {
    const { user, res } = await login();
    const original = cookieValue(res, 'refresh_token');
    expect((await refreshWith(original)).status).toBe(200);

    // 로테이션된 세션의 폐기 시각을 유예(10초) 밖으로 옮긴다.
    await prisma.refreshSession.updateMany({
      where: { userId: user.id, replacedById: { not: null } },
      data: { revokedAt: new Date(Date.now() - 11_000) },
    });

    const reused = await refreshWith(original);
    expect(reused.status).toBe(401);
    expect(parseFailure(reused).code).toBe('UNAUTHORIZED');
  });

  it('로그아웃 이후에는 유예 시간 안이어도 이전 refresh 토큰을 거절한다', async () => {
    const { res } = await login();
    const original = cookieValue(res, 'refresh_token');
    const rotated = await refreshWith(original);
    expect(rotated.status).toBe(200);

    const logout = await createTestClient()
      .post('/auth/logout')
      .set('Cookie', [
        `access_token=${cookieValue(rotated, 'access_token')}`,
        `refresh_token=${cookieValue(rotated, 'refresh_token')}`,
      ]);
    expect(logout.status).toBe(200);

    expect((await refreshWith(original)).status).toBe(401);
    expect((await refreshWith(cookieValue(rotated, 'refresh_token'))).status).toBe(401);
  });
});

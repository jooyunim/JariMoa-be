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

const findSetCookie = (res: Response, name: string): string | undefined =>
  setCookies(res).find((cookie) => cookie.startsWith(`${name}=`));

const cookieValue = (res: Response, name: string): string => {
  const cookie = findSetCookie(res, name);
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

describe('session_hint 쿠키', () => {
  it('로그인·갱신 시 Path=/ HttpOnly로 설정한다', async () => {
    const { res } = await login();

    const hint = findSetCookie(res, 'session_hint');
    expect(hint).toBeDefined();
    expect(hint).toContain('Path=/;');
    expect(hint).toContain('HttpOnly');

    const refreshed = await refreshWith(cookieValue(res, 'refresh_token'));
    expect(refreshed.status).toBe(200);
    expect(findSetCookie(refreshed, 'session_hint')).toBeDefined();
  });

  it('로그아웃 시 지운다', async () => {
    const { res } = await login();

    const logout = await createTestClient()
      .post('/auth/logout')
      .set('Cookie', [
        `access_token=${cookieValue(res, 'access_token')}`,
        `refresh_token=${cookieValue(res, 'refresh_token')}`,
      ]);

    expect(logout.status).toBe(200);
    expect(findSetCookie(logout, 'session_hint')).toMatch(
      /^session_hint=;.*Expires=Thu, 01 Jan 1970/,
    );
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

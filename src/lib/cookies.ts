import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_TTL_SEC, REFRESH_TTL_SEC } from './token';

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
// refresh 쿠키는 FE proxy가 모든 페이지 요청에서 바로 갱신할 수 있게 `Path=/`로 둔다 ([OD-12](docs/OPEN-DECISIONS.md)).
// 예전 경로(`/auth`) 쿠키가 남아 있으면 `/auth/*` 요청에 두 값이 함께 실려 오래된 값이 먼저 읽히므로, 발급·삭제 때 함께 지운다.
const LEGACY_REFRESH_PATH = '/auth';

const cookieBaseOptions = (): CookieOptions => {
  const sameSiteEnv = process.env.COOKIE_SAME_SITE?.toLowerCase();
  const sameSite: CookieOptions['sameSite'] =
    sameSiteEnv === 'lax' || sameSiteEnv === 'strict' || sameSiteEnv === 'none'
      ? sameSiteEnv
      : 'none';

  const secure =
    process.env.COOKIE_SECURE === 'true' ||
    process.env.NODE_ENV === 'production' ||
    sameSite === 'none';

  const options: CookieOptions = {
    httpOnly: true,
    secure,
    sameSite,
  };

  if (process.env.COOKIE_DOMAIN) {
    options.domain = process.env.COOKIE_DOMAIN;
  }

  return options;
};

const readCookie = (req: Request, name: string): string | undefined => {
  const cookies: unknown = req.cookies;
  if (typeof cookies !== 'object' || cookies === null) {
    return undefined;
  }
  const value = (cookies as Record<string, unknown>)[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

const setAuthCookies = (res: Response, accessToken: string, refreshToken: string): void => {
  const base = cookieBaseOptions();
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...base,
    path: '/',
    maxAge: ACCESS_TTL_SEC * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...base,
    path: '/',
    maxAge: REFRESH_TTL_SEC * 1000,
  });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: LEGACY_REFRESH_PATH });
};

const clearAuthCookies = (res: Response): void => {
  const base = cookieBaseOptions();
  res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: LEGACY_REFRESH_PATH });
};

export { ACCESS_COOKIE, REFRESH_COOKIE, readCookie, setAuthCookies, clearAuthCookies };

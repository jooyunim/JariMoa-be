import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_TTL_SEC, REFRESH_TTL_SEC } from './token';

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
// 값 없는 로그인 표시. refresh 쿠키는 `Path=/auth`라 FE proxy가 공개 페이지에서 볼 수 없어,
// "access는 만료됐지만 refresh가 있을 수 있음"을 알리는 용도로만 쓴다 (토큰 아님).
const SESSION_HINT_COOKIE = 'session_hint';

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
    path: '/auth',
    maxAge: REFRESH_TTL_SEC * 1000,
  });
  res.cookie(SESSION_HINT_COOKIE, '1', {
    ...base,
    path: '/',
    maxAge: REFRESH_TTL_SEC * 1000,
  });
};

const clearAuthCookies = (res: Response): void => {
  const base = cookieBaseOptions();
  res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: '/auth' });
  res.clearCookie(SESSION_HINT_COOKIE, { ...base, path: '/' });
};

export {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  SESSION_HINT_COOKIE,
  readCookie,
  setAuthCookies,
  clearAuthCookies,
};

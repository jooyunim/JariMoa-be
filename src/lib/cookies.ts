import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_TTL_SEC, REFRESH_TTL_SEC } from './token';

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';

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
};

const clearAuthCookies = (res: Response): void => {
  const base = cookieBaseOptions();
  res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: '/auth' });
};

export { ACCESS_COOKIE, REFRESH_COOKIE, readCookie, setAuthCookies, clearAuthCookies };

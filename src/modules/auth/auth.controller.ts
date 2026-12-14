import type { NextFunction, Request, Response } from 'express';
import { clearAuthCookies, readCookie, REFRESH_COOKIE, setAuthCookies } from '../../lib/cookies';
import { AppError } from '../../lib/error';
import {
  acceptAdminInviteService,
  createAdminInviteService,
  loginService,
  logoutService,
  meService,
  refreshService,
  signupService,
} from './auth.service';
import {
  adminInviteAcceptBodySchema,
  adminInviteBodySchema,
  loginBodySchema,
  parseWithZod,
  signupBodySchema,
} from './auth.schema';

const signup = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = parseWithZod(signupBodySchema, req.body);
    const { user, tokens } = await signupService(body);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.status(201).json({
      success: true,
      code: 'SIGNUP_OK',
      message: '회원가입이 완료되었습니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = parseWithZod(loginBodySchema, req.body);
    const { user, tokens } = await loginService(body);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.status(200).json({
      success: true,
      code: 'LOGIN_OK',
      message: '로그인되었습니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const logout = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }
    const refreshToken = readCookie(req, REFRESH_COOKIE);
    await logoutService(refreshToken, req.user.id);
    clearAuthCookies(res);
    res.status(200).json({
      success: true,
      code: 'LOGOUT_OK',
      message: '로그아웃되었습니다.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const refresh = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refreshToken = readCookie(req, REFRESH_COOKIE);
    const { user, tokens } = await refreshService(refreshToken);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.status(200).json({
      success: true,
      code: 'REFRESH_OK',
      message: '토큰이 재발급되었습니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const me = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }
    const user = await meService(req.user.id);
    res.status(200).json({
      success: true,
      code: 'ME_OK',
      message: '현재 사용자 정보입니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const createAdminInvite = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }
    const { email } = parseWithZod(adminInviteBodySchema, req.body);
    const data = await createAdminInviteService(req.user.id, email);
    res.status(201).json({
      success: true,
      code: 'ADMIN_INVITE_CREATED',
      message: '관리자 초대를 발송했습니다.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const acceptAdminInvite = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = parseWithZod(adminInviteAcceptBodySchema, req.body);
    const { user, tokens } = await acceptAdminInviteService(body);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.status(201).json({
      success: true,
      code: 'ADMIN_INVITE_ACCEPTED',
      message: '관리자 가입이 완료되었습니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export { signup, login, logout, refresh, me, createAdminInvite, acceptAdminInvite };

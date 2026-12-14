import type { NextFunction, Request, Response } from 'express';
import { clearAuthCookies } from '../../lib/cookies';
import { AppError } from '../../lib/error';
import { withdrawService } from './account.service';

const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user.id;
};

const withdraw = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    await withdrawService(userId);
    clearAuthCookies(res);
    res.status(200).json({
      success: true,
      code: 'ACCOUNT_WITHDRAWN',
      message: '회원 탈퇴가 완료되었습니다.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export { withdraw };

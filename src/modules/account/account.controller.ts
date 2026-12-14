import type { NextFunction, Request, Response } from 'express';
import { clearAuthCookies } from '../../lib/cookies';
import { AppError } from '../../lib/error';
import { parseWithZod, updateMeBodySchema } from './account.schema';
import { updateMeService, withdrawService } from './account.service';

const requireUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  return req.user.id;
};

const updateMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = requireUserId(req);
    const body = parseWithZod(updateMeBodySchema, req.body);
    const user = await updateMeService(userId, body);
    res.status(200).json({
      success: true,
      code: 'ACCOUNT_UPDATED',
      message: '프로필이 수정되었습니다.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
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

export { updateMe, withdraw };

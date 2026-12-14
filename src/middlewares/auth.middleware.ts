import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { AppError } from '../lib/error';
import { ACCESS_COOKIE, readCookie } from '../lib/cookies';
import { verifyAccessToken } from '../lib/token';
import prisma from '../lib/prisma';

const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = readCookie(req, ACCESS_COOKIE);
    if (!token) {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }

    let payload: { sub: string; role: Role };
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        deletedAt: true,
        suspendedAt: true,
      },
    });

    if (!user) {
      throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
    }
    if (user.deletedAt) {
      throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
    }
    if (user.suspendedAt) {
      throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
    }

    req.user = { id: user.id, role: user.role };
    next();
  } catch (error) {
    next(error);
  }
};

const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError('권한이 없습니다.', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };

export { requireAuth, requireRole };

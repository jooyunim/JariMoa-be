import { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/error';

const errorMiddleware = (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      code: err.code,
      message: err.message,
    });
    return;
  }

  res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    message: '서버 오류가 발생했습니다.',
  });
};

export default errorMiddleware;

import { createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';

const ACCESS_TTL_SEC = 15 * 60;
const REFRESH_TTL_SEC = 7 * 24 * 60 * 60;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type AccessTokenPayload = {
  sub: string;
  role: Role;
};

type RefreshTokenPayload = {
  sub: string;
  sid: string;
};

const ROLES: ReadonlySet<string> = new Set<string>(Object.values(Role));

const isRole = (value: string): value is Role => ROLES.has(value);

const isJwtPayloadRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET 환경 변수가 필요합니다.');
  }
  return secret;
};

const hashToken = (token: string): string => {
  return createHash('sha256').update(token).digest('hex');
};

const signAccessToken = (userId: string, role: Role): string => {
  const payload: AccessTokenPayload = { sub: userId, role };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: ACCESS_TTL_SEC });
};

const signRefreshToken = (userId: string, sessionId: string): string => {
  const payload: RefreshTokenPayload = { sub: userId, sid: sessionId };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: REFRESH_TTL_SEC });
};

const verifyAccessToken = (token: string): AccessTokenPayload => {
  const decoded: unknown = jwt.verify(token, getJwtSecret());
  if (!isJwtPayloadRecord(decoded)) {
    throw new Error('Invalid access token');
  }

  const sub = decoded.sub;
  const role = decoded.role;
  if (typeof sub !== 'string' || typeof role !== 'string' || !isRole(role)) {
    throw new Error('Invalid access token payload');
  }

  return { sub, role };
};

const verifyRefreshToken = (token: string): RefreshTokenPayload => {
  const decoded: unknown = jwt.verify(token, getJwtSecret());
  if (!isJwtPayloadRecord(decoded)) {
    throw new Error('Invalid refresh token');
  }

  const sub = decoded.sub;
  const sid = decoded.sid;
  if (typeof sub !== 'string' || typeof sid !== 'string') {
    throw new Error('Invalid refresh token payload');
  }

  return { sub, sid };
};

const createInviteToken = (): string => {
  return randomBytes(32).toString('hex');
};

const refreshExpiresAt = (): Date => {
  return new Date(Date.now() + REFRESH_TTL_SEC * 1000);
};

const inviteExpiresAt = (): Date => {
  return new Date(Date.now() + INVITE_TTL_MS);
};

export {
  ACCESS_TTL_SEC,
  REFRESH_TTL_SEC,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  createInviteToken,
  refreshExpiresAt,
  inviteExpiresAt,
};
export type { AccessTokenPayload, RefreshTokenPayload };

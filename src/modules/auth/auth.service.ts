import { randomUUID } from 'crypto';
import type { DesignerStatus, RefreshSession } from '@prisma/client';
import { Resend } from 'resend';
import { AppError } from '../../lib/error';
import { hashPassword, verifyPassword } from '../../lib/password';
import {
  createInviteToken,
  hashToken,
  inviteExpiresAt,
  refreshExpiresAt,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../lib/token';
import {
  acceptAdminInvite,
  createRefreshSession,
  createUser,
  findAdminInviteByTokenHash,
  findRefreshSessionById,
  findUserByEmail,
  findUserByIdPublic,
  findUserByPhone,
  revokeAllRefreshSessionsForUser,
  revokeRefreshSession,
  rotateRefreshSession,
  upsertAdminInvite,
  type UserPublic,
} from './auth.repository';

type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

type PublicUser = Omit<UserPublic, 'designer'> & {
  designer: null | {
    id: string;
    nickname: string;
    status: DesignerStatus;
    deletedAt: Date | null;
  };
};

const toPublicUser = (user: UserPublic): PublicUser => {
  const { designer, ...rest } = user;
  return {
    ...rest,
    designer: designer
      ? {
          id: designer.id.toString(),
          nickname: designer.nickname,
          status: designer.status,
          deletedAt: designer.deletedAt,
        }
      : null,
  };
};

type SignupInput = {
  role: 'CLIENT' | 'DESIGNER';
  email: string;
  password: string;
  name: string;
  nickname: string;
  phoneNumber: string;
};

type LoginInput = {
  email: string;
  password: string;
};

const assertEmailAvailable = async (email: string) => {
  const existing = await findUserByEmail(email);
  if (!existing) {
    return;
  }
  if (existing.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }
  if (!existing.deletedAt) {
    throw new AppError('이미 사용 중인 이메일입니다.', 409, 'EMAIL_ALREADY_EXISTS');
  }
};

const assertPhoneAvailable = async (phoneNumber: string) => {
  const existing = await findUserByPhone(phoneNumber);
  if (!existing) {
    return;
  }
  if (existing.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }
  if (!existing.deletedAt) {
    throw new AppError('이미 사용 중인 휴대전화입니다.', 409, 'PHONE_ALREADY_EXISTS');
  }
};

type TokenUser = { id: string; role: UserPublic['role'] };

const buildSessionTokens = (user: TokenUser) => {
  const sessionId = randomUUID();
  const refreshToken = signRefreshToken(user.id, sessionId);
  return {
    session: {
      id: sessionId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshExpiresAt(),
    },
    tokens: { accessToken: signAccessToken(user.id, user.role), refreshToken },
  };
};

const issueTokens = async (user: TokenUser): Promise<AuthTokens> => {
  const { session, tokens } = buildSessionTokens(user);
  await createRefreshSession(session);
  return tokens;
};

const rotateTokens = async (user: TokenUser, previousSessionId: string): Promise<AuthTokens> => {
  const { session, tokens } = buildSessionTokens(user);
  await rotateRefreshSession(previousSessionId, session);
  return tokens;
};

// 로테이션 직후 같은 refresh 토큰으로 겹쳐 들어온 요청(여러 탭·prefetch 동시 갱신)을 허용하는 시간.
const REFRESH_ROTATION_GRACE_MS = 10_000;
// 유예 판단 시 따라갈 후속 세션 최대 개수 (유예 시간 안의 연속 로테이션만 고려).
const MAX_ROTATION_HOPS = 5;

/**
 * 로테이션으로 막 폐기된 세션이면 true.
 * 후속 세션 체인 끝이 아직 살아 있어야 한다 — 로그아웃·전체 폐기(`replacedById` 없이 폐기) 이후에는 거절.
 */
const isWithinRotationGrace = async (session: RefreshSession): Promise<boolean> => {
  if (!session.revokedAt || !session.replacedById) {
    return false;
  }
  const now = Date.now();
  if (now - session.revokedAt.getTime() > REFRESH_ROTATION_GRACE_MS) {
    return false;
  }

  let nextId: string | null = session.replacedById;
  for (let hop = 0; hop < MAX_ROTATION_HOPS && nextId; hop += 1) {
    const next = await findRefreshSessionById(nextId);
    if (!next || next.userId !== session.userId || next.expiresAt.getTime() <= now) {
      return false;
    }
    if (!next.revokedAt) {
      return true;
    }
    nextId = next.replacedById;
  }
  return false;
};

const signupService = async (
  input: SignupInput,
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  await assertEmailAvailable(input.email);
  await assertPhoneAvailable(input.phoneNumber);

  const passwordHash = await hashPassword(input.password);
  const user = await createUser({
    email: input.email,
    password: passwordHash,
    name: input.name,
    nickname: input.nickname,
    phoneNumber: input.phoneNumber,
    role: input.role,
  });
  const tokens = await issueTokens(user);
  return { user: toPublicUser(user), tokens };
};

const loginService = async (
  input: LoginInput,
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const existing = await findUserByEmail(input.email);
  if (!existing) {
    throw new AppError('이메일 또는 비밀번호가 올바르지 않습니다.', 401, 'INVALID_CREDENTIALS');
  }
  if (existing.deletedAt) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }
  if (existing.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }

  const ok = await verifyPassword(input.password, existing.password);
  if (!ok) {
    throw new AppError('이메일 또는 비밀번호가 올바르지 않습니다.', 401, 'INVALID_CREDENTIALS');
  }

  const user = await findUserByIdPublic(existing.id);
  if (!user) {
    throw new AppError('이메일 또는 비밀번호가 올바르지 않습니다.', 401, 'INVALID_CREDENTIALS');
  }

  const tokens = await issueTokens(user);
  return { user: toPublicUser(user), tokens };
};

const logoutService = async (refreshToken: string | undefined, userId: string) => {
  if (refreshToken) {
    try {
      const payload = verifyRefreshToken(refreshToken);
      if (payload.sub === userId) {
        const session = await findRefreshSessionById(payload.sid);
        if (session && !session.revokedAt) {
          await revokeRefreshSession(session.id);
        }
      }
    } catch {
      // 쿠키가 이미 만료·위조되어도 로그아웃은 성공으로 처리
    }
  }
  await revokeAllRefreshSessionsForUser(userId);
};

const refreshService = async (
  refreshToken: string | undefined,
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  if (!refreshToken) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }

  let payload: { sub: string; sid: string };
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }

  const session = await findRefreshSessionById(payload.sid);
  if (
    !session ||
    session.userId !== payload.sub ||
    session.expiresAt.getTime() <= Date.now() ||
    session.tokenHash !== hashToken(refreshToken)
  ) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  if (session.revokedAt && !(await isWithinRotationGrace(session))) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }

  const user = await findUserByIdPublic(payload.sub);
  if (!user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  if (user.deletedAt) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }
  if (user.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }

  // 유예로 통과한 요청은 이미 폐기된 세션이라 로테이션 대신 새 세션만 발급한다.
  const tokens = session.revokedAt ? await issueTokens(user) : await rotateTokens(user, session.id);
  return { user: toPublicUser(user), tokens };
};

const meService = async (userId: string): Promise<PublicUser> => {
  const user = await findUserByIdPublic(userId);
  if (!user) {
    throw new AppError('로그인이 필요합니다.', 401, 'UNAUTHORIZED');
  }
  if (user.deletedAt) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }
  if (user.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }
  return toPublicUser(user);
};

const sendInviteEmail = async (email: string, token: string) => {
  const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
  const inviteUrl = `${appUrl}/admin/invite/accept?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info('[auth] Admin invite (RESEND_API_KEY 없음):', { email, inviteUrl });
    return;
  }

  const resend = new Resend(apiKey);
  const from = process.env.RESEND_FROM ?? 'onboarding@resend.dev';
  await resend.emails.send({
    from,
    to: email,
    subject: '[Booking] 관리자 초대',
    html: `<p>관리자로 초대되었습니다.</p><p><a href="${inviteUrl}">가입하기</a></p><p>이 링크는 7일 후 만료됩니다.</p>`,
  });
};

const createAdminInviteService = async (invitedById: string, email: string) => {
  const existingUser = await findUserByEmail(email);
  if (existingUser && !existingUser.deletedAt) {
    throw new AppError('이미 사용 중인 이메일입니다.', 409, 'EMAIL_ALREADY_EXISTS');
  }

  const token = createInviteToken();
  const invite = await upsertAdminInvite({
    email,
    tokenHash: hashToken(token),
    invitedById,
    expiresAt: inviteExpiresAt(),
  });

  await sendInviteEmail(email, token);

  return {
    id: invite.id,
    email: invite.email,
    expiresAt: invite.expiresAt,
  };
};

const acceptAdminInviteService = async (input: {
  token: string;
  email: string;
  password: string;
  name: string;
}): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const invite = await findAdminInviteByTokenHash(hashToken(input.token));
  if (!invite || invite.acceptedAt || invite.email !== input.email) {
    throw new AppError('유효하지 않은 초대입니다.', 400, 'INVITE_INVALID');
  }
  if (invite.expiresAt.getTime() <= Date.now()) {
    throw new AppError('만료된 초대입니다.', 400, 'INVITE_EXPIRED');
  }

  await assertEmailAvailable(input.email);

  const passwordHash = await hashPassword(input.password);
  const user = await acceptAdminInvite({
    inviteId: invite.id,
    email: input.email,
    password: passwordHash,
    name: input.name,
  });
  const tokens = await issueTokens(user);
  return { user: toPublicUser(user), tokens };
};

export {
  signupService,
  loginService,
  logoutService,
  refreshService,
  meService,
  createAdminInviteService,
  acceptAdminInviteService,
};

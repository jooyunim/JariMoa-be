import type { AdminInvite, Prisma, RefreshSession, Role, User } from '@prisma/client';
import prisma from '../../lib/prisma';

const userPublicSelect = {
  id: true,
  email: true,
  name: true,
  nickname: true,
  phoneNumber: true,
  description: true,
  role: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  suspendedAt: true,
  suspendedReason: true,
  designer: {
    select: {
      id: true,
      nickname: true,
      status: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.UserSelect;

type UserPublic = Prisma.UserGetPayload<{ select: typeof userPublicSelect }>;

const findUserByEmail = (email: string): Promise<User | null> =>
  prisma.user.findUnique({
    where: { email },
  });

const findUserByPhone = (phoneNumber: string): Promise<User | null> =>
  prisma.user.findFirst({
    where: { phoneNumber, deletedAt: null },
  });

const findUserByIdPublic = (id: string): Promise<UserPublic | null> =>
  prisma.user.findUnique({
    where: { id },
    select: userPublicSelect,
  });

const createUser = (data: {
  email: string;
  password: string;
  name: string;
  nickname: string;
  phoneNumber?: string | null;
  role: Role;
}): Promise<UserPublic> =>
  prisma.user.create({
    data: {
      email: data.email,
      password: data.password,
      name: data.name,
      nickname: data.nickname,
      phoneNumber: data.phoneNumber ?? null,
      role: data.role,
    },
    select: userPublicSelect,
  });

const createRefreshSession = (data: {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}): Promise<RefreshSession> =>
  prisma.refreshSession.create({
    data,
  });

const findRefreshSessionById = (id: string): Promise<RefreshSession | null> =>
  prisma.refreshSession.findUnique({
    where: { id },
  });

const revokeRefreshSession = (id: string): Promise<RefreshSession> =>
  prisma.refreshSession.update({
    where: { id },
    data: { revokedAt: new Date() },
  });

/** 새 세션 생성과 기존 세션 폐기(후속 id 기록)를 한 트랜잭션으로 처리한다. */
const rotateRefreshSession = (
  previousId: string,
  next: { id: string; userId: string; tokenHash: string; expiresAt: Date },
): Promise<[RefreshSession, RefreshSession]> =>
  prisma.$transaction([
    prisma.refreshSession.create({ data: next }),
    prisma.refreshSession.update({
      where: { id: previousId },
      data: { revokedAt: new Date(), replacedById: next.id },
    }),
  ]);

const revokeAllRefreshSessionsForUser = (userId: string): Promise<Prisma.BatchPayload> =>
  prisma.refreshSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

const findPendingAdminInviteByEmail = (email: string): Promise<AdminInvite | null> =>
  prisma.adminInvite.findFirst({
    where: { email, acceptedAt: null },
    orderBy: { createdAt: 'desc' },
  });

const findAdminInviteByTokenHash = (tokenHash: string): Promise<AdminInvite | null> =>
  prisma.adminInvite.findUnique({
    where: { tokenHash },
  });

const upsertAdminInvite = async (data: {
  email: string;
  tokenHash: string;
  invitedById: string;
  expiresAt: Date;
}): Promise<AdminInvite> => {
  const existing = await findPendingAdminInviteByEmail(data.email);
  if (existing) {
    return prisma.adminInvite.update({
      where: { id: existing.id },
      data: {
        tokenHash: data.tokenHash,
        invitedById: data.invitedById,
        expiresAt: data.expiresAt,
        acceptedAt: null,
      },
    });
  }
  return prisma.adminInvite.create({ data });
};

const acceptAdminInvite = async (params: {
  inviteId: string;
  email: string;
  password: string;
  name: string;
}): Promise<UserPublic> => {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: params.email,
        password: params.password,
        name: params.name,
        nickname: params.name,
        phoneNumber: null,
        role: 'ADMIN',
      },
      select: userPublicSelect,
    });
    await tx.adminInvite.update({
      where: { id: params.inviteId },
      data: { acceptedAt: new Date() },
    });
    return user;
  });
};

export {
  userPublicSelect,
  findUserByEmail,
  findUserByPhone,
  findUserByIdPublic,
  createUser,
  createRefreshSession,
  findRefreshSessionById,
  revokeRefreshSession,
  rotateRefreshSession,
  revokeAllRefreshSessionsForUser,
  findPendingAdminInviteByEmail,
  findAdminInviteByTokenHash,
  upsertAdminInvite,
  acceptAdminInvite,
};
export type { UserPublic };

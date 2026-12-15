import type { Prisma, User } from '@prisma/client';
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

const findUserById = (id: string): Promise<User | null> =>
  prisma.user.findUnique({
    where: { id },
  });

const findActiveUserByPhone = (phoneNumber: string): Promise<User | null> =>
  prisma.user.findFirst({
    where: { phoneNumber, deletedAt: null },
  });

const updateUserProfile = async (params: {
  userId: string;
  name?: string;
  nickname?: string | null;
  description?: string | null;
  phoneNumber?: string;
}): Promise<UserPublic | null> => {
  const { userId, ...data } = params;
  const result = await prisma.user.updateMany({
    where: { id: userId, deletedAt: null },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.nickname !== undefined && { nickname: data.nickname }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.phoneNumber !== undefined && { phoneNumber: data.phoneNumber }),
    },
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: userPublicSelect,
  });
};

const withdrawUser = (params: { userId: string; passwordHash: string }): Promise<User> => {
  const { userId, passwordHash } = params;
  const anonymizedEmail = `deleted_${userId}@deleted.local`;
  const anonymizedPhone = `deleted_${userId}`;

  return prisma.$transaction(async (tx) => {
    await tx.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.designer.updateMany({
      where: { userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    return tx.user.update({
      where: { id: userId },
      data: {
        email: anonymizedEmail,
        phoneNumber: anonymizedPhone,
        password: passwordHash,
        deletedAt: new Date(),
      },
    });
  });
};

export { findUserById, findActiveUserByPhone, updateUserProfile, withdrawUser };
export type { UserPublic };

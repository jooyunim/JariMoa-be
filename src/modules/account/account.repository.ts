import type { User } from '@prisma/client';
import prisma from '../../lib/prisma';

const findUserById = (id: string): Promise<User | null> =>
  prisma.user.findUnique({
    where: { id },
  });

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

export { findUserById, withdrawUser };

import { randomBytes } from 'crypto';
import { Prisma, type DesignerStatus } from '@prisma/client';
import { AppError } from '../../lib/error';
import { hashPassword } from '../../lib/password';
import {
  findActiveUserByPhone,
  findUserById,
  updateUserProfile,
  withdrawUser,
  type UserPublic,
} from './account.repository';
import type { UpdateMeBody } from './account.schema';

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

const assertActiveUser = async (userId: string) => {
  const user = await findUserById(userId);
  if (!user || user.deletedAt) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }
  if (user.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }
  return user;
};

const updateMeService = async (userId: string, body: UpdateMeBody): Promise<PublicUser> => {
  await assertActiveUser(userId);

  if (body.phoneNumber !== undefined) {
    const existing = await findActiveUserByPhone(body.phoneNumber);
    if (existing && existing.id !== userId) {
      throw new AppError('이미 사용 중인 휴대전화입니다.', 409, 'PHONE_ALREADY_EXISTS');
    }
  }

  let updated: UserPublic | null;
  try {
    updated = await updateUserProfile({
      userId,
      ...(body.name !== undefined && { name: body.name }),
      ...(body.nickname !== undefined && { nickname: body.nickname }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.phoneNumber !== undefined && { phoneNumber: body.phoneNumber }),
    });
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError('이미 사용 중인 휴대전화입니다.', 409, 'PHONE_ALREADY_EXISTS');
    }
    throw error;
  }

  if (!updated) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }

  return toPublicUser(updated);
};

const withdrawService = async (userId: string): Promise<void> => {
  await assertActiveUser(userId);
  const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
  await withdrawUser({ userId, passwordHash });
};

export { updateMeService, withdrawService };

import { randomBytes } from 'crypto';
import { AppError } from '../../lib/error';
import { hashPassword } from '../../lib/password';
import { findUserById, withdrawUser } from './account.repository';

const withdrawService = async (userId: string): Promise<void> => {
  const user = await findUserById(userId);
  if (!user || user.deletedAt) {
    throw new AppError('탈퇴한 계정입니다.', 401, 'ACCOUNT_DELETED');
  }
  if (user.suspendedAt) {
    throw new AppError('정지된 계정입니다.', 401, 'ACCOUNT_SUSPENDED');
  }

  const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
  await withdrawUser({ userId, passwordHash });
};

export { withdrawService };

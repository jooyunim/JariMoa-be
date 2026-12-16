import 'dotenv/config';
import { hashPassword } from '../lib/password';
import prisma from '../lib/prisma';

const seedAdmin = async () => {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  const name = process.env.ADMIN_BOOTSTRAP_NAME ?? 'Admin';

  if (!email || !password) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD가 필요합니다.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD는 8자 이상이어야 합니다.');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && !existing.deletedAt) {
    if (existing.role !== 'ADMIN') {
      throw new Error(`이미 존재하는 이메일이며 ADMIN이 아닙니다: ${email}`);
    }
    console.info(`이미 ADMIN이 있습니다: ${email}`);
    return;
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      email,
      password: passwordHash,
      name,
      nickname: name,
      phoneNumber: null,
      role: 'ADMIN',
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
    },
  });

  console.info('ADMIN 부트스트랩 완료:', user);
};

seedAdmin()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

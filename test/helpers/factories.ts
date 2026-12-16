import { randomUUID } from 'crypto';
import type { Designer, Prisma, Role, User } from '@prisma/client';
import prisma from '../../src/lib/prisma';

// 로그인 테스트가 아니면 해시가 필요 없어 고정 문자열을 쓴다. 로그인 테스트는 hashPassword로 직접 넣는다.
const PLACEHOLDER_PASSWORD_HASH = 'not-a-real-bcrypt-hash';

type CreateUserInput = Partial<Omit<Prisma.UserUncheckedCreateInput, 'role'>> & { role?: Role };

const createUser = async (input: CreateUserInput = {}): Promise<User> => {
  const unique = randomUUID();
  return prisma.user.create({
    data: {
      email: `user-${unique}@test.local`,
      password: PLACEHOLDER_PASSWORD_HASH,
      name: '테스트 사용자',
      nickname: '테스트 닉네임',
      role: 'CLIENT',
      ...input,
    },
  });
};

type CreateDesignerInput = Partial<Omit<Prisma.DesignerUncheckedCreateInput, 'userId'>> & {
  user?: User;
};

/** DESIGNER 역할 User와 Designer 프로필을 함께 만든다. */
const createDesigner = async (
  input: CreateDesignerInput = {},
): Promise<{ user: User; designer: Designer }> => {
  const { user: givenUser, ...designerData } = input;
  const user = givenUser ?? (await createUser({ role: 'DESIGNER' }));
  const designer = await prisma.designer.create({
    data: {
      userId: user.id,
      nickname: '테스트 디자이너',
      ...designerData,
    },
  });
  return { user, designer };
};

export { createUser, createDesigner };

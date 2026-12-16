import { prisma, resetDatabase } from '../helpers/db';

// jest `setupFilesAfterEnv`(integration): 테스트마다 빈 DB에서 시작한다.
beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

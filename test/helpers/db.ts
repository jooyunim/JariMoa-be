import prisma from '../../src/lib/prisma';

/** `_prisma_migrations`를 뺀 모든 테이블을 비우고 시퀀스를 초기화한다. */
const resetDatabase = async (): Promise<void> => {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
  `;
  if (rows.length === 0) {
    return;
  }

  // 테이블 이름은 pg_tables에서 읽은 값만 쓴다 (사용자 입력 아님).
  const tables = rows.map((row) => `"${row.tablename.replace(/"/g, '""')}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
};

export { prisma, resetDatabase };

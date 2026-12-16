// 테스트 프로세스 공통 환경변수. 개발용 `.env`는 읽지 않는다.

const DEFAULT_TEST_DATABASE_URL = 'postgresql://postgres:postgres@localhost:5433/booking_test';

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1']);

// 통합 테스트는 매번 전체 테이블을 TRUNCATE한다. 로컬의 `*_test` DB가 아니면 시작하지 않는다.
const resolveTestDatabaseUrl = (): string => {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');

  if (!dbName.endsWith('_test')) {
    throw new Error(
      `테스트 DB 이름은 '_test'로 끝나야 합니다 (현재: '${dbName}'). 개발/운영 DB 보호용 검사입니다.`,
    );
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `테스트 DB는 localhost에만 연결할 수 있습니다 (현재: '${parsed.hostname}'). 개발/운영 DB 보호용 검사입니다.`,
    );
  }
  return url;
};

const buildTestEnv = (): Record<string, string> => ({
  // `dotenv/config`(app.ts, prisma.config.ts)가 개발용 `.env`를 주입하지 않게 막는다.
  DOTENV_CONFIG_PATH: '/dev/null',
  DOTENV_CONFIG_QUIET: 'true',
  NODE_ENV: 'test',
  DATABASE_URL: resolveTestDatabaseUrl(),
  JWT_SECRET: 'test-jwt-secret',
  // 비어 있으면 메일을 보내지 않고 로그만 남긴다 (auth.service sendInviteEmail).
  RESEND_API_KEY: '',
  FE_ORIGINS: 'http://localhost:3000',
});

export { buildTestEnv };

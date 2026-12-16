import { execFileSync } from 'child_process';
import { buildTestEnv } from './test-env';

// 통합 테스트 시작 전 1회: 테스트 DB 스키마를 최신 migration으로 맞춘다.
const globalSetup = (): void => {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, ...buildTestEnv() },
    stdio: 'inherit',
  });
};

export default globalSetup;

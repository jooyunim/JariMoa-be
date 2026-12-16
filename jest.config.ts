import type { Config } from 'jest';
import { createDefaultPreset } from 'ts-jest';

const { transform } = createDefaultPreset({ tsconfig: '<rootDir>/tsconfig.test.json' });

const common = {
  testEnvironment: 'node',
  transform,
  setupFiles: ['<rootDir>/test/setup/env.ts'],
};

const config: Config = {
  // 통합 테스트는 DB 하나를 공유하고 테스트마다 TRUNCATE한다.
  // 실행 방법(npm script, npx jest, IDE)과 관계없이 순차 실행되도록 설정에서 강제한다.
  maxWorkers: 1,
  projects: [
    {
      ...common,
      displayName: 'unit',
      testMatch: ['<rootDir>/test/unit/**/*.test.ts'],
    },
    {
      ...common,
      displayName: 'integration',
      testMatch: ['<rootDir>/test/integration/**/*.test.ts'],
      globalSetup: '<rootDir>/test/setup/global-setup.ts',
      setupFilesAfterEnv: ['<rootDir>/test/setup/integration.ts'],
    },
  ],
};

export default config;

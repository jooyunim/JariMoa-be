import type { Config } from 'jest';
import { createDefaultPreset } from 'ts-jest';

const { transform } = createDefaultPreset({ tsconfig: '<rootDir>/tsconfig.test.json' });

const common = {
  testEnvironment: 'node',
  transform,
  setupFiles: ['<rootDir>/test/setup/env.ts'],
};

const config: Config = {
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

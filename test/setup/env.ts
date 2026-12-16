import { buildTestEnv } from './test-env';

// jest `setupFiles`: 각 테스트 파일이 앱 코드를 import하기 전에 실행된다.
Object.assign(process.env, buildTestEnv());

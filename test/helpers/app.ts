import request from 'supertest';
import app from '../../src/app';

/** HTTP 통합 테스트용 클라이언트. 앱 부트스트랩이 바뀌면(예: Nest 전환) 이 함수만 고친다. */
const createTestClient = () => request(app);

export { createTestClient };

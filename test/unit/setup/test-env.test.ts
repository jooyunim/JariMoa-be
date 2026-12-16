import { buildTestEnv } from '../../setup/test-env';

// 통합 테스트가 TRUNCATE할 DB를 고르는 보호 검사. DB에는 접속하지 않는다.
describe('buildTestEnv (테스트 DB 보호 검사)', () => {
  const original = process.env.TEST_DATABASE_URL;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.TEST_DATABASE_URL;
    } else {
      process.env.TEST_DATABASE_URL = original;
    }
  });

  it.each([
    'postgresql://postgres:postgres@localhost:5433/booking_test',
    'postgresql://postgres:postgres@127.0.0.1:5432/booking_test',
  ])('로컬 *_test DB는 허용: %s', (url) => {
    process.env.TEST_DATABASE_URL = url;
    expect(buildTestEnv().DATABASE_URL).toBe(url);
  });

  it.each(['booking', 'booking_latest', 'contest', 'test_booking'])(
    "이름이 '_test'로 끝나지 않으면 거부: %s",
    (dbName) => {
      process.env.TEST_DATABASE_URL = `postgresql://postgres:postgres@localhost:5433/${dbName}`;
      expect(() => buildTestEnv()).toThrow("'_test'로 끝나야");
    },
  );

  it('localhost가 아닌 호스트는 거부', () => {
    process.env.TEST_DATABASE_URL =
      'postgresql://postgres:postgres@db.example.com:5432/booking_test';
    expect(() => buildTestEnv()).toThrow('localhost에만');
  });
});

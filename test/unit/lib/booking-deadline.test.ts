import { isBeforeBookingDeadline } from '../../../src/lib/booking-deadline';

// 예약 신청 마감(시작 30분 전) 경계값. 예약 생성과 예약 가능 시간 조회가 함께 쓰는 규칙이다.

const START_AT = new Date('2026-12-21T05:00:00.000Z'); // KST 14:00
const MINUTE_MS = 60 * 1000;
const before = (ms: number) => new Date(START_AT.getTime() - ms);

describe('isBeforeBookingDeadline', () => {
  it.each([
    ['31분 전', before(31 * MINUTE_MS)],
    ['30분 전 정각 (마감 시각 포함)', before(30 * MINUTE_MS)],
  ])('%s이면 신청 가능', (_label, now) => {
    expect(isBeforeBookingDeadline(START_AT, now)).toBe(true);
  });

  it.each([
    ['마감 1ms 뒤', before(30 * MINUTE_MS - 1)],
    ['29분 전', before(29 * MINUTE_MS)],
    ['시작 시각', START_AT],
    ['시작 후', new Date(START_AT.getTime() + MINUTE_MS)],
  ])('%s이면 신청 불가', (_label, now) => {
    expect(isBeforeBookingDeadline(START_AT, now)).toBe(false);
  });
});

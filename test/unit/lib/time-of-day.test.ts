import { AppError } from '../../../src/lib/error';
import {
  formatTimeOfDay,
  parseTimeOfDay,
  timeDateToParts,
  timePartsToDate,
} from '../../../src/lib/time-of-day';

describe('parseTimeOfDay', () => {
  it.each([
    ['00:00', { hour: 0, minute: 0 }],
    ['09:30', { hour: 9, minute: 30 }],
    ['23:59', { hour: 23, minute: 59 }],
    ['10:15:45', { hour: 10, minute: 15 }],
  ])('%s → %o', (input, expected) => {
    expect(parseTimeOfDay(input)).toEqual(expected);
  });

  it.each(['24:00', '9:30', '12:60', '', 'abc'])('잘못된 형식 %p는 VALIDATION_FAILED', (input) => {
    expect(() => parseTimeOfDay(input)).toThrow(AppError);
    try {
      parseTimeOfDay(input);
    } catch (error) {
      expect(error).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    }
  });
});

describe('formatTimeOfDay', () => {
  it('시·분을 HH:mm으로 0 채움', () => {
    expect(formatTimeOfDay(9, 5)).toBe('09:05');
    expect(formatTimeOfDay(23, 0)).toBe('23:00');
  });
});

describe('timePartsToDate / timeDateToParts', () => {
  it('UTC 성분으로 왕복 변환된다', () => {
    const date = timePartsToDate(18, 45);
    expect(date.toISOString()).toBe('1970-01-01T18:45:00.000Z');
    expect(timeDateToParts(date)).toEqual({ hour: 18, minute: 45 });
  });
});

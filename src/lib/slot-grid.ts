import { AppError } from './error';

const isThirtyMinuteGrid = (date: Date): boolean =>
  date.getUTCSeconds() === 0 &&
  date.getUTCMilliseconds() === 0 &&
  (date.getUTCMinutes() === 0 || date.getUTCMinutes() === 30);

const assertThirtyMinuteGrid = (date: Date, label: string): void => {
  if (!isThirtyMinuteGrid(date)) {
    throw new AppError(
      `${label}은 30분 격자(00/30분, 초·밀리초 0)여야 합니다.`,
      400,
      'VALIDATION_FAILED',
    );
  }
};

const assertHalfOpenRange = (startAt: Date, endAt: Date): void => {
  if (!(startAt.getTime() < endAt.getTime())) {
    throw new AppError('endAt은 startAt보다 이후여야 합니다.', 400, 'VALIDATION_FAILED');
  }
};

export { isThirtyMinuteGrid, assertThirtyMinuteGrid, assertHalfOpenRange };

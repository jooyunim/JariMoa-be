/** 예약 신청 마감: 시작 시각 기준 30분 전 ([REQUIREMENTS.md](docs/REQUIREMENTS.md) §6.1). */
const BOOKING_DEADLINE_MINUTES = 30;

/**
 * 지금 신청할 수 있는지 (`now <= startAt - 30m`). 마감 시각 정각까지는 신청할 수 있다.
 * 예약 생성(`POST /reservations`)과 예약 가능 시간 조회가 같은 규칙을 쓰도록 여기서만 판단한다.
 */
const isBeforeBookingDeadline = (startAt: Date, now: Date): boolean =>
  now.getTime() <= startAt.getTime() - BOOKING_DEADLINE_MINUTES * 60 * 1000;

export { BOOKING_DEADLINE_MINUTES, isBeforeBookingDeadline };

# Architecture

백엔드(Express) 설계. 도메인 규칙은 [REQUIREMENTS.md](./REQUIREMENTS.md), DB는 [DATABASE.md](./DATABASE.md).

## 1. 핵심 기능

1. **예약** — 시간 구간 예약·상태 전이·취소 (슬롯/결제는 스키마 확장 시)
2. **알림** — 앱 내 알림 (카카오 later)
3. **인증/인가** — role별 접근 제어 (**목표**. 현재 데모는 미적용 → [OD-8](./OPEN-DECISIONS.md))

## 2. Role별 담당

| 역할 (스키마) | 담당 |
| --- | --- |
| `CLIENT` | 예약, 취소, 알림, 리뷰 |
| `DESIGNER` | 프로필·시술·스케줄, 예약 조회/승인·취소, 리뷰 확인 |
| `ADMIN` | 회원 조회·정지, 공지, admin 초대 |

> 요구사항 문서의 `OWNER`/`Store`는 제품 방향. **현재 구현 SSOT는 `DESIGNER` + Designer 프로필.** 미결: [OPEN-DECISIONS.md](./OPEN-DECISIONS.md)

## 3. 레이어

```
router → controller → service → repository → Prisma
```

| 레이어 | 책임 |
| --- | --- |
| router | path, middleware(auth/role은 later) |
| controller | req/res, status, 성공 `{ success, code, message, data }` |
| service | 도메인 규칙, `AppError(message, status, code)`, 트랜잭션 |
| repository | Prisma 쿼리만 |

응답·`code` 계약: [API_SPEC.md](./API_SPEC.md) §응답 형식.

현재 모듈: `src/modules/designer`  
권장 추가: `auth`, `account`, `reservation`, `notification`, `review`, `admin`

## 4. 예약 흐름 (현재 스키마 기준)

```
CLIENT → Designer 선택 → Service + 시간
      → Reservation PENDING 생성
      → DESIGNER 승인 → RESERVED  / 거절 → REJECTED
      → COMPLETED | NO_SHOW | CANCELED
```

요구사항의 결제·HELD 슬롯 모델은 [REQUIREMENTS.md](./REQUIREMENTS.md) / [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) 참고. 스키마에 Slot이 생기면 아래로 이행:

```
점유: N슬롯 HELD + Reservation PENDING   (한 트랜잭션)
성공: Reservation RESERVED + N슬롯 RESERVED
만료/실패: 슬롯 AVAILABLE + Reservation CANCELED
```

## 5. 인증/인가 (BE)

**현재(데모):** 회원가입·로그인·role middleware 없음. CLIENT/DESIGNER/ADMIN은 FE UI에서 전환해 확인. 상세: [OD-8](./OPEN-DECISIONS.md).

**목표(later):**

| 항목 | 담당 |
| --- | --- |
| 토큰 저장 | HttpOnly Cookie |
| 인증·권한 검사 | Express middleware |
| 현재 사용자 | `GET /auth/me` |

```
POST /auth/login  → Cookie 발급
GET  /auth/me     → User (deleted/suspended 거부)
```

- `deletedAt != null` → 로그인 거부
- `suspendedAt != null` → 로그인 거부 (“정지된 계정입니다.”)
- FE 라우트 가드는 UX용. **실제 인가는 항상 Express.** (later)

## 6. 서버 검증 (필수)

- 시작 시간 30분 단위
- 시작 30분 전까지만 신청
- `endAt = startAt + durationMinutes`
- 영업시간(`WeeklySchedule`/`ScheduleException`)·`CalendarBlock` 충돌
- 중복 예약(동일 designer·시간 겹침) — Slot 도입 전 쿼리로 검증
- 취소·상태 변경 권한 (본인 client / 해당 designer)
- 리뷰: 조건 충족 + 본인 + 1회

상태 변경·슬롯/예약 해제는 **트랜잭션**. 알림은 **커밋 성공 후** 발송.

## 7. 스케줄러 (예정)

| Job | 동작 |
| --- | --- |
| Reminder | 예약 24h 전 → `REMINDER` |
| Auto complete | `endAt + 30m` 후 RESERVED → COMPLETED → `REVIEW_REQUEST` |
| Hold expiry | Slot 도입 시 `heldUntil < now` HELD → AVAILABLE |

## 8. 관련 문서

- [DATABASE.md](./DATABASE.md) — 현재 Prisma ERD
- [API_SPEC.md](./API_SPEC.md) — API 초안
- [REQUIREMENTS.md](./REQUIREMENTS.md) — 제품 요구
- [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) — 미결

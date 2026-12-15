# Architecture

백엔드(Express) 설계. 도메인 규칙은 [REQUIREMENTS.md](./REQUIREMENTS.md), DB는 [DATABASE.md](./DATABASE.md).

## 1. 핵심 기능

1. **예약** — Slot 점유 + Reservation 상태 전이·취소 (결제·HELD는 later)
2. **알림** — 앱 내 알림 (카카오 later)
3. **인증/인가** — `CLIENT`/`DESIGNER`/`ADMIN` 회원가입·로그인 및 role별 접근 제어 ([OD-8](./OPEN-DECISIONS.md), [OD-12](./OPEN-DECISIONS.md))

Later (v1 비구현): **CLIENT↔DESIGNER 실시간 채팅**, **Admin 문의(비실시간)** — [OD-13](./OPEN-DECISIONS.md).

## 2. Role별 담당

| 역할 (스키마) | 담당 |
| --- | --- |
| `CLIENT` | 예약, 취소, 알림, 리뷰 |
| `DESIGNER` | 프로필·시술·스케줄·CancelPolicy, 예약 조회·취소·완료·노쇼, 리뷰 확인 |
| `ADMIN` | 회원 조회·정지, 공지, admin 초대 |

> **제품·구현 SSOT:** `DESIGNER` + Designer **1프로필**. Store·OWNER **비범위** (later도 아님).  
> → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-2.

## 3. 레이어

```
router → controller → service → repository → Prisma
```

| 레이어 | 책임 |
| --- | --- |
| router | path, middleware (`requireAuth` / `requireRole`) |
| controller | req/res, status, 성공 `{ success, code, message, data }` |
| service | 도메인 규칙, `AppError(message, status, code)`, 트랜잭션 |
| repository | Prisma 쿼리만 |
| schema | Zod 입력 검증 (query/params/body) |

모듈은 `src/modules/<name>/` 아래에 두고, **아래 5개 파일을 만든다.**

```
src/modules/<name>/
  <name>.router.ts
  <name>.controller.ts
  <name>.service.ts
  <name>.repository.ts
  <name>.schema.ts
```

응답·`code` 계약: [API_SPEC.md](./API_SPEC.md) §응답 형식.

현재 모듈: `src/modules/auth`, `src/modules/designer`  
권장 추가: `account`, `reservation`, `notification`, `review`, `admin`

## 4. 예약 흐름 (현재 SSOT)

```
CLIENT → Designer 선택 → Service + 날짜·시간 (+ 추가사항)
      → 구간 N개 Slot AVAILABLE→RESERVED (version 낙관락) + Reservation RESERVED
      → COMPLETED | NO_SHOW | CANCELED
```

- 디자이너 승인 / `REJECTED` **없음** ([OD-3](./OPEN-DECISIONS.md)).
- 노쇼·완료: 해당 **디자이너 수동**. `endAt+30m` 후 자동 COMPLETED.
- 동시성: [OD-11](./OPEN-DECISIONS.md), [§6.6](#66-동시성-제어-slot--낙관적-락).

결제·HELD later:

```
점유: N슬롯 HELD + Reservation PENDING   (한 트랜잭션)
성공: Reservation RESERVED + N슬롯 RESERVED
만료/실패: 슬롯 AVAILABLE + Reservation CANCELED
```

## 5. 인증/인가 (BE)

`CLIENT` / `DESIGNER` / `ADMIN` 역할별 회원가입·로그인 및 role middleware. 계약: [OD-8](./OPEN-DECISIONS.md), [OD-12](./OPEN-DECISIONS.md).

| 항목 | 담당 |
| --- | --- |
| 토큰 | access(15m) + refresh(7d) JWT. HttpOnly Cookie (`access_token`, `refresh_token`) |
| refresh 저장 | `RefreshSession` (토큰 해시). 로테이션·로그아웃·탈퇴 시 폐기 |
| 인증·권한 검사 | `requireAuth` + `requireRole` (매 요청 deleted/suspended DB 재확인) |
| 현재 사용자 | `GET /auth/me` only |
| CORS | `credentials` + `FE_ORIGINS` allowlist |

```
POST /auth/signup  → CLIENT|DESIGNER User 생성
POST /auth/login   → Cookie 발급 (RefreshSession 생성)
POST /auth/refresh → refresh 로테이션 + access 재발급
POST /auth/logout  → RefreshSession revoke + Cookie clear
GET  /auth/me      → User (password 제외, deleted/suspended 거부)
```

- `deletedAt != null` → 로그인·보호 API 거부 (`ACCOUNT_DELETED`)
- `suspendedAt != null` → 로그인·보호 API 거부 (`ACCOUNT_SUSPENDED`)
- Public signup에서 `ADMIN` 거부. Admin은 초대 수락 또는 `seed:admin`
- FE 라우트 가드는 UX용. **실제 인가는 항상 Express.**

## 6. 서버 검증 (필수)

예약 **생성** 검증 SSOT는 아래. 실패 `code`: [API_SPEC.md](./API_SPEC.md) `POST /reservations` 초안.  
제품 요약: [REQUIREMENTS.md](./REQUIREMENTS.md) §6.1.  
**상태:** 규칙 확정 · 예약 생성 로직 **미구현**. 동시성: [§6.6](#66-동시성-제어-slot--낙관적-락) / [OD-11](./OPEN-DECISIONS.md).

### 6.1 시간·구간

| 규칙 | 내용 |
| --- | --- |
| 구간 | `[startAt, endAt)` — 끝 시각 미포함. 10:00~11:00 다음 **11:00 시작 허용** |
| 겹침 | `existing.startAt < req.endAt && existing.endAt > req.startAt` → 거절 |
| 시작 단위 | 30분 단위만 |
| `endAt` | `startAt + durationMinutes` (서버 계산, 클라이언트 불신) |
| `durationMinutes` | **> 0** 및 **30분 배수** (`durationMinutes % 30 === 0`) |
| 과거 | `startAt < now` → 거절 (`RESERVATION_TOO_LATE`) |
| 마감 | `now <= startAt - 30분` 이면 허용 (딱 30분 전 **포함**) |
| 예약 가능 범위 | KST 기준 `startAt`의 날짜가 **D+0 ~ D+55**(56일) 밖이면 거절. Slot은 D+0 ~ D+57(58일)까지 사전 생성 → [§6.7](#67-slot-운영-정책) |

타임존 (앱 정책):

- DB `timestamptz`는 **절대 시각**을 담는다. KST라는 존 자체를 보존하는 타입이 아니다.
- 저장·비교 기준은 **UTC**로 둔다 (드라이버/세션 관례 포함).
- `WeeklySchedule` / `ScheduleException`의 `Time`·날짜는 **KST 벽시계**로 해석하는 앱 약속이다.
- `startAt`과 영업 가능 여부를 맞출 때 **명시적으로 KST로 변환**한 뒤 비교한다.
- 과거·30분 마감은 **서버 now** (클라이언트 시계 불신).

### 6.2 점유 상태 (시간 충돌 대상)

| 상태 | 점유 |
| --- | --- |
| `RESERVED` | 막음 |
| `PENDING` (결제 later) | 막음 |
| `CANCELED` | 안 막음 |
| `COMPLETED` / `NO_SHOW` | 점유 목록에서 제외 |
| `deletedAt != null` | 안 막음 |

### 6.3 디자이너·시술

- Designer: 존재, `deletedAt == null`, **`ACTIVE`만** 신규 예약
- Service: 존재, `deletedAt == null`, `durationMinutes > 0`
- **소유:** `service.designerId === request.designerId` (앱 검증 + DB 복합 FK)
- User 탈퇴·정지와 생성 검증 연결: **미정** (생성 검증에 아직 넣지 않음)
- DB 복합 FK `(serviceId, designerId) → Service(id, designerId)` 적용 (`Service`에 `@@unique([id, designerId])`). 앱 검증으로 명확한 에러 코드(`SERVICE_DESIGNER_MISMATCH`)를 반환하고, DB 복합 FK로 소유 관계 무결성을 최종 보장한다.

### 6.4 스케줄 우선순위

1. 해당 날짜에 `ScheduleException` 있으면 `WeeklySchedule`을 **덮어씀**
   - `CLOSED` → 그날 종일 불가
   - `CUSTOM_HOURS` → 그날은 예외 start/end만 영업
2. 예외 없으면 `WeeklySchedule` (요일)
3. `CalendarBlock`은 위 **가능 시간 안에서 추가 차단**
4. 예약 구간 **전체**가 가능 시간 ∩ ¬블록 안에 있어야 함

`WeeklySchedule`은 주간 JSON 한 행이 아니라 **요일별 행**이다. 예외 덮어쓰기·Slot 동기화·요일 단위 제약을 단순하게 유지하기 위함이다. 상세 근거: [DATABASE.md](./DATABASE.md) `WeeklySchedule`.

스케줄 **등록** 규칙(예외 upsert·블록 겹침 거절·Slot 동기화)은 [OD-10](./OPEN-DECISIONS.md), [§6.7](#67-slot-운영-정책).

### 6.5 기타 (생성 이후·공통)

- 중복 예약 검사: 구간 N슬롯 `AVAILABLE` + `version` 조건부 갱신 ([§6.6](#66-동시성-제어-slot--낙관적-락))
- 취소·상태 변경 권한 (본인 client / 해당 designer)
- CancelPolicy에 따른 고객 취소·취소 요청 (스키마 반영됨. API·검증·MANUAL resolve는 later)
- 리뷰: 조건 충족 + 본인 + 1회

상태 변경·슬롯/예약 해제는 **트랜잭션**. 알림은 **커밋 성공 후** 발송.

### 6.6 동시성 제어 (Slot + 낙관적 락) — [OD-11](./OPEN-DECISIONS.md)

**점유 단위:** `Slot` 30분. `@@unique([designerId, startAt])`.  
**낙관락:** `UPDATE … WHERE id=? AND version=? AND status=AVAILABLE` 후 `version++`.  
`status`만으로는 `AVAILABLE→HELD→AVAILABLE` 같은 재오픈(ABA)에서 오래된 읽기를 거절하기 어려워 `version`을 둔다.  
앱이 락을 잡아 줄을 세우지는 않음. 동일 row 동시 `UPDATE` 시 PG 내부 짧은 대기는 있을 수 있음.  
**트랜잭션 격리 수준:** PostgreSQL 기본값(`READ COMMITTED`) 유지. 동시성 제어는 격리 수준이 아니라 `Slot` 조건부 `UPDATE`의 영향 행 수로 판단한다. `READ COMMITTED`에서는 커밋된 최신 행을 재평가해 충돌 시 영향 행 `0`으로 일관되게 처리할 수 있으며, `REPEATABLE READ` 이상은 직렬화 충돌 에러(`P2034` 등) 별도 처리·운영 비용이 추가되므로 쓰지 않는다.

**결제 전 생성 — 단일 트랜잭션 (정책. 생성 API는 미구현):**

```
1. 디자이너·시술·시간·스케줄 검증 (§6.1–6.4)
2. 트랜잭션 시작
3. [startAt, endAt)를 덮는 N슬롯 조회 (ID·version 확인)
4. Reservation INSERT (RESERVED) + StatusHistory (Slot.reservationId FK 선행)
5. N슬롯을 startAt 오름차순으로 전부 조건부 UPDATE → RESERVED, version+1, reservationId
   → 하나라도 영향 0행이면 Reservation 포함 전체 rollback / 409 RESERVATION_TIME_CONFLICT
6. 커밋 후 알림
```

부분 점유 금지: N개 중 일부만 성공한 채 커밋하지 않음.  
클라이언트 자동 재시도 없음.  
**결제 later:** 5 대신 `HELD` + `heldUntil`, Reservation `PENDING` → 결제 후 `RESERVED`.  
### 6.7 Slot 운영 정책 — [OD-11](./OPEN-DECISIONS.md)

불변식: `AVAILABLE` = 영업시간 안·차단 없음. `BLOCKED` = 활성 `CalendarBlock` 존재. `RESERVED` = 취소·거절되지 않은 예약에 연결. 같은 디자이너 Slot은 시간 비겹침.

| 항목 | 정책 |
| --- | --- |
| 날짜 범위 (KST, D+0=오늘) | 예약 가능 D+0~D+55 (56일). Slot 사전 생성 D+0~D+57 (58일, 여유 2일) |
| 생성·동기화 | 스케줄 저장 시 58일 즉시 반영 (**스케줄 + Slot = 단일 트랜잭션**). 매일 `KST 02:00` 배치는 실행일 기준 D+0~D+57에서 **없는 칸만** `ON CONFLICT DO NOTHING` |
| 스케줄 변경 | 영업시간 안·없음 → 생성(활성 Block이면 `BLOCKED`). 안·있음 → 유지. 밖·`AVAILABLE` → **삭제**. 밖·`RESERVED`/`BLOCKED` → 유지 |
| 격자·비겹침 | 앱 검증(밀리초 포함 맞춤) + DB `CHECK` (`slot_30min_grid_check`: 00/30분·0초·+30m) + `@@unique([designerId, startAt])`. CHECK 밀리초 migration 보강 **안 함**. 추가 인덱스는 병목 확인 전까지 두지 않음 → [OD-11](./OPEN-DECISIONS.md) |
| 시술 시간 | `durationMinutes` 30분 배수만 |
| 영업시간 축소 | 확정 예약 자동 취소 안 함. 디자이너 안내·직접 조율. 축소된 `AVAILABLE`만 삭제 |
| CalendarBlock | `BLOCKED`는 Block 전용. 등록은 전부 아니면 전무 + **Block+Slot 단일 트랜잭션**. 중복 거절 + 디자이너 행 `FOR UPDATE`. 영업시간 밖이어도 기존 예약과 겹치면 거절. `Slot.calendarBlockId` FK → [OD-11](./OPEN-DECISIONS.md) |
| 과거 예약 Slot | `COMPLETED`/`NO_SHOW`의 Slot은 `RESERVED` 유지 |
| Reconciliation | 매일 `KST 03:00` Read-Only. 구간·designerId·`reservationId`/`calendarBlockId` 실존·일치·상태까지 검증. 02:00 배치 성공 여부 확인 |

스케줄 변경↔예약 생성: **추가 직렬화 없음**(Slot 경쟁만) → [OD-11](./OPEN-DECISIONS.md).

## 7. 스케줄러 (예정)

| Job | 동작 |
| --- | --- |
| Slot generation | 매일 `KST 02:00` — 58일 범위에서 없는 Slot만 채움 (`ON CONFLICT DO NOTHING`, 디자이너/청크 단위 트랜잭션) |
| Reconciliation | 매일 `KST 03:00` — Read-Only 정합성 점검·알림 (02:00 배치 성공 여부 포함, 결제 later 시 확장) |
| Reminder | 매시 KST 정각(+기동 시 1회) — `JobWatermark`로 미처리 `startAt` 구간 보충 후, 행 잠금·상태/`startAt` 재검증 하에 client `REMINDER` (reservationId당 1회) |
| Auto complete | `endAt + 30m` 후 RESERVED → COMPLETED → `REVIEW_REQUEST` |
| Hold expiry | 결제 later: `heldUntil < now` 인 `HELD` → `AVAILABLE` |

## 8. 관련 문서

- [DATABASE.md](./DATABASE.md) — 현재 Prisma ERD
- [API_SPEC.md](./API_SPEC.md) — API 초안
- [REQUIREMENTS.md](./REQUIREMENTS.md) — 제품 요구
- [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) — 미결

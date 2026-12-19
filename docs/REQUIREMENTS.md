# 요구사항 (v1)

> **제품·구현 SSOT:** `CLIENT` / `DESIGNER` / `ADMIN`. 사업 단위는 **Designer 1프로필**만.  
> OWNER·Store 다중 **비범위** (later도 아님). → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-2.

## 1. 목표

고객에게는 미용 예약을 더 쉽게, 디자이너에게는 예약·운영 시스템을 제공한다.

| 우선순위 | 범위 |
| --- | --- |
| **Must** | 고객 예약·취소 / 디자이너 프로필·시술·스케줄·예약 조회·취소·완료·노쇼 / admin 최소 기능 |
| **Should** | 리뷰 |
| **Out of scope (v1)** | 카카오 알림, 채팅·문의, 멤버십, 쿠폰, 잔금 온라인 결제 |
| **Later** | 결제(예약금), 카카오 알림, **CLIENT↔DESIGNER 실시간 채팅**, **Admin 문의(비실시간)** |

알림: **앱 내 알림 must** → 카카오 알림은 later.

### Later: 채팅·문의 (v1 비구현)

| 구분 | 대상 | UX | 비고 |
| --- | --- | --- | --- |
| 실시간 채팅 | `CLIENT` ↔ `DESIGNER` | 실시간 소통창 (WebSocket 등) | 예약·시술 관련 상호 소통 |
| Admin 문의 | `CLIENT`/`DESIGNER` → `ADMIN` | **비실시간** (문의 등록 → 답변·앱 내 알림) | 실시간 채팅창 아님 |

→ [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-13.

---

## 2. 역할 (Role) — 현재

| Role | 설명 |
| --- | --- |
| `CLIENT` | 고객. 예약·취소·리뷰 |
| `DESIGNER` | 디자이너. 프로필·시술·스케줄, 예약 조회/취소/완료/노쇼, 정산·리뷰 확인, **CancelPolicy** 설정 |
| `ADMIN` | 관리자. 초대 가입, 회원 조회/정지, 전체 공지 |

OWNER / Store: **제품 비범위** ([OD-2](./OPEN-DECISIONS.md)).

---

## 3. 인증 플로우

공통: `deletedAt != null` → 로그인 거부. `suspendedAt != null` → 로그인 거부(“정지된 계정입니다.”).  
`CLIENT` / `DESIGNER` / `ADMIN` 역할별 회원가입·로그인·role middleware → [OD-8](./OPEN-DECISIONS.md), 세부 [OD-12](./OPEN-DECISIONS.md).

### 3.1 CLIENT

1. 회원가입: `POST /auth/signup` (`role=CLIENT`) — 이메일, 비밀번호, 비밀번호 확인, 이름, **닉네임(필수)**, 휴대전화
2. 로그인

### 3.2 DESIGNER

1. 회원가입: `POST /auth/signup` (`role=DESIGNER`) — 이메일, 비밀번호, 비밀번호 확인, 이름, **닉네임(필수)**, 휴대전화
2. 로그인 (Designer 프로필 없어도 가능)
3. Designer 프로필 등록 (시술·스케줄·취소 정책 등) — `Designer.nickname` 필수

### 3.3 ADMIN

1. Resend 초대 (또는 첫 ADMIN은 `seed:admin`)
2. 회원가입: 이메일, 비밀번호, 비밀번호 확인, 이름 (`phoneNumber` 없음). `nickname`은 `name`으로 채움
3. 로그인
4. 초대 토큰 만료: **7일**

---

## 4. 계정 규칙

| 항목 | 규칙 |
| --- | --- |
| 휴대전화 | **중복 불가** (본인 인증·알림·계정 찾기) |
| 닉네임 | **필수** · **중복 허용** (리뷰·표시용 `User.nickname`. 디자이너 공개명은 `Designer.nickname`) |
| Soft delete | `deletedAt` 사용 |

### 탈퇴

- 같은 이메일/휴대전화로 **재가입 허용**
- 기존 행은 새 user가 아니라 **기존 row 익명화 + soft delete** 후, 재가입 시 **새 user 생성**

탈퇴 시 필드 처리:

```
phoneNumber = deleted_{userId}
email       = deleted_{userId}@deleted.local
password    = 랜덤 hash
name        = 탈퇴회원
nickname    = 탈퇴회원
description = null
deletedAt   = now
```

DESIGNER는 Designer 프로필도 함께 익명화한다 (고객의 지난 예약·리뷰에는 디자이너가 "탈퇴회원"으로 보인다):

```
Designer.nickname      = 탈퇴회원
Designer.description   = null
Designer.workplaceName = null
Designer.address       = null
Designer.deletedAt     = now
```

**탈퇴 시 예약:** 시작 전 예약을 일괄 취소한다 (취소 정책 미적용 — 취소 기한이 지난 예약도 탈퇴로 취소되는 것을 허용, 결제 도입 시 재검토). 고객 탈퇴 → 디자이너에게, 디자이너 탈퇴 → 고객에게 취소 알림. 탈퇴 전 취소될 예약 건수를 안내한다 → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-15

### 정지 (Admin)

- 로그인 불가
- **재가입 불가** (동일 이메일/휴대전화 차단)
- 안내: “정지된 계정입니다.”

**디자이너 정지:** 시작 전 예약을 일괄 취소하고 고객에게 알린다 → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-15  
**고객 정지:** 시작 전 예약을 일괄 취소하고 해당 디자이너에게 알린다. 이력의 변경 주체는 정지한 관리자 → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-1

**디자이너·프로필 승인/거부:** **없음** (가입·프로필 등록 후 바로 운영 가능)

---

## 5. 인가 (권한)

### CLIENT

- 본인 예약만 조회/취소
- 본인 리뷰만 작성·수정·삭제
- 플로우: 디자이너 리스트 → 디자이너 상세 → 예약(시술·날짜·시간·추가사항) → **확정** → 알림  
  → 취소: 예약 내역 → 취소(또는 취소 요청) → 확인 모달 → 완료 → 알림

### DESIGNER

- 본인 예약만 조회/취소/완료/노쇼
- 프로필·시술·스케줄·**CancelPolicy** 등록/수정
- 날짜별 예약 확인, 월별 예약 건수 등 통계
- 리뷰 확인
- 취소는 **정책과 무관하게 항상 가능** (샵 사정), 환불 기본 100%(결제 도입 시), client에 `CANCELED` 알림

### ADMIN

- 전체/대상 공지 (`GENERAL`)
- client/designer 회원 리스트 조회·정지. 탈퇴 회원은 기본 목록에서 제외하고 탈퇴 필터로만 조회 → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md) OD-15

---

## 6. 예약·슬롯 규칙

### 6.1 기본

| 항목 | 규칙 |
| --- | --- |
| 슬롯 단위 | 디자이너별 **30분** (시술 소요에 따라 N슬롯 점유). `Slot` 모델 + 낙관적 락(`version`) |
| 선택 순서 | **디자이너 → 시술 / 날짜·시간** (시술=리스트, 시간=달력) |
| 예약 가능 범위 | KST 기준 **오늘부터 56일**(D+0~D+55). 밖이면 거절 |
| 슬롯 생성 | 스케줄 저장 시 **58일**(D+0~D+57) 즉시 생성·동기화 + 매일 새벽 배치로 빠진 칸 채움(여유 2일). → [OD-11](./OPEN-DECISIONS.md) |
| 연속 점유 | 시술 60분 → 슬롯 2개 점유. `durationMinutes`는 **30분 배수**만 허용 |
| 예약 마감 | 시작 **30분 전 포함**까지 신청 가능 (`now <= startAt - 30m`). 과거 `startAt` 거절 |
| 구간 | `[startAt, endAt)` — 맞닿기(11:00 종료→11:00 시작) **허용**, 겹침 거절 |
| 영업시간 | 예약 구간 **전체**가 가능 시간 안에 포함. 예외가 있으면 weekly **덮어씀**. CalendarBlock은 추가 차단 |
| 영업시간 축소 | 확정 예약 **자동 취소 안 함**. 디자이너 안내·직접 조율. 축소된 `AVAILABLE` Slot만 삭제 |
| 시작 시각 | 30분 단위만 허용 |
| `endAt` | 서버가 `durationMinutes`(> 0, 30분 배수)로 계산 |
| 타임존 | `timestamptz`=절대시각(UTC 기준). 영업·예외 `Time`은 KST로 **명시 변환** 후 비교. 마감·과거는 서버 now. 상세 → [ARCHITECTURE.md](./ARCHITECTURE.md) §6.1 |
| 점유 | `RESERVED`(+ later `PENDING`)만. `CANCELED`/soft delete 비점유. `COMPLETED`/`NO_SHOW`는 충돌 목록 제외 |
| 디자이너 | `ACTIVE`만 신규 예약 |
| 시술 | 미삭제 + 해당 `designerId` 소유 (앱 검증 + DB 복합 FK) |

상세·실패 code: [ARCHITECTURE.md](./ARCHITECTURE.md) §6, [API_SPEC.md](./API_SPEC.md) `POST /reservations`.

### 6.2 확정 방식

- **가능하면 자동 확정.** 디자이너 승인/`REJECTED` 없음. ([OD-3](./OPEN-DECISIONS.md))
- **결제 도입 전(현재):** 검증 통과 시 `RESERVED` 생성
- **결제 도입 후:** 홀드 `PENDING` → 결제 성공 → `RESERVED` (아래 6.3)

### 6.3 동시성 (더블부킹 방지) — Slot + 낙관적 락

**확정:** `Slot.version` 낙관적 락. ([OD-11](./OPEN-DECISIONS.md))

**결제 전 (현재):**

| 단계 | 동작 |
| --- | --- |
| 점유 | 구간을 덮는 N슬롯이 모두 `AVAILABLE`일 때만 `RESERVED`로 갱신 (`WHERE version = ?`, `version++`), `Reservation RESERVED` 생성, `slot.reservationId` 연결 |
| 충돌 | 한 슬롯이라도 version 불일치 / 비-AVAILABLE → `409 RESERVATION_TIME_CONFLICT` (대기·자동 재시도 없음) |
| 취소 | `Reservation CANCELED`, N슬롯 `AVAILABLE` (`version++`). 해제 조회는 `designerId` + 예약 `[startAt, endAt)` (+ `reservationId` 안전 조건) — 기존 `@@unique([designerId, startAt])` 인덱스 사용 |

**결제 도입 후 (later):** 임시 홀드(`HELD`) + `heldUntil`.

| 단계 | 동작 |
| --- | --- |
| 점유 | N슬롯 `AVAILABLE` → `HELD` (`heldUntil = now+5m`, `version++`), `Reservation PENDING`, `slot.reservationId` |
| 결제 성공 | `Reservation RESERVED` + N슬롯 `RESERVED` (`version++`) |
| 결제 실패 / 만료 | N슬롯 `AVAILABLE` + `Reservation CANCELED` (`version++`) |
| 취소 | `Reservation CANCELED`, N슬롯 `AVAILABLE` |

상태 변경·슬롯 해제는 **트랜잭션**, 알림은 **커밋 성공 후** 발송.  
`COMPLETED`/`NO_SHOW` 예약의 Slot은 `RESERVED`로 유지(점유 이력).

### 6.4 스케줄 쓰기·Slot 동기화 — [OD-10](./OPEN-DECISIONS.md)·[OD-11](./OPEN-DECISIONS.md)

| 항목 | 규칙 |
| --- | --- |
| ScheduleException | 같은 `(designerId, date)`는 upsert(덮어쓰기) |
| CalendarBlock 겹침 | 동일 디자이너 블록끼리 겹침 **거절**. 동시 등록은 디자이너 행 `FOR UPDATE`로 직렬화. Slot↔Block은 `Slot.calendarBlockId` FK → [OD-11](./OPEN-DECISIONS.md) |
| CalendarBlock 시각 | `startAt`/`endAt` 30분 격자 (앱에서 밀리초 맞춤; DB CHECK는 초=0·30분 격자) |
| 차단 등록 | 대상 Slot이 모두 `AVAILABLE`일 때만 `BLOCKED` (`version++`, `calendarBlockId` 설정). `RESERVED`/`BLOCKED`가 하나라도 있으면 전체 거절. **Block 저장 + Slot 변경 = 한 트랜잭션** |
| 차단 해제 | `calendarBlockId`로 대상 칸 조회. 영업시간 안 `BLOCKED` → `AVAILABLE` (`version++`, FK 해제). 밖이면 삭제 |
| 영업시간 밖 차단 | `CalendarBlock`만 저장 가능(이후 칸 생기면 `BLOCKED`). **기존 예약과 구간이 겹치면 거절**(Slot 유무 무관) → OD-11 |
| 스케줄 저장 | 스케줄 변경 + Slot 동기화를 **한 트랜잭션**으로 처리. 스케줄↔예약 **추가 직렬화 없음**(Slot 경쟁만) → OD-11 |

상세: [ARCHITECTURE.md](./ARCHITECTURE.md) §6.7.

---

## 7. 예약 상태 전이

```
(결제 전)     → RESERVED → COMPLETED
                         → NO_SHOW
                         → CANCELED

(결제 후) PENDING → RESERVED → …
          PENDING → CANCELED   (결제 실패·홀드 만료·취소)
```

| 상태 | 의미 |
| --- | --- |
| `PENDING` | 결제/홀드 중 (결제 도입 후) |
| `RESERVED` | 예약 확정 |
| `COMPLETED` | 이용 완료 (리뷰 작성 가능) |
| `NO_SHOW` | 노쇼 (디자이너 수동, 리뷰·예약금 환불 없음) |
| `CANCELED` | 취소 |

추가 규칙:

- 노쇼 처리 주체: **디자이너 (수동)**
- `COMPLETED` ↔ `NO_SHOW`: 디자이너가 **당일 23:59까지** 상호 변경 가능
- 종료 시각 + 버퍼 **30분** 후: **자동 COMPLETED**
- 이력: `ReservationStatusHistory`에 from/to, changedBy, reason 기록

> **폐기:** “미용사 승인 후 확정 / `REJECTED`”. 확정 = 가능 시 자동(`RESERVED`). 스키마 `REJECTED`는 제거 또는 미사용.

---

## 8. 취소·환불

**디자이너별** `CancelPolicy` ([OD-4](./OPEN-DECISIONS.md)).

| Policy | client 취소 | 환불 (결제 도입 시) |
| --- | --- | --- |
| `ALWAYS` | 즉시 가능 | 예약금 100% |
| `BEFORE_DAYS` | `cancelBeforeDays`(1~14일) 이전만 즉시 취소·환불. 이후는 `NO_REFUND`와 동일 | 기간 내 100% / 이후 환불 없음 |
| `NO_REFUND` | 취소 가능 | 환불 없음 |
| `MANUAL` | client는 **취소 요청만** | 환불 금액은 디자이너가 선택 (전액 / 부분 / 없음). 디자이너 상세에 취소 안내 문구 표시 |

### 디자이너 취소

- 정책과 무관하게 **항상 가능**
- 환불 기본 **100%** (고객 귀책 아님, 결제 도입 시)
- client에게 `CANCELED` 알림

### UI 요약

| 주체 | UI |
| --- | --- |
| 고객 | 정책에 따라 **취소** 또는 **취소 요청** + 환불 안내 |
| 디자이너 | 본인 취소는 항상 **취소**. `MANUAL`일 때만 고객 요청 처리·환불 선택 |

취소·상태 변경·슬롯 해제는 **트랜잭션**, 알림은 **성공 후** 발송.

---

## 9. 리뷰 (Should)

- `COMPLETED` 이후만 **1회** 작성
- 예약 1건당 리뷰 1개 (`reservationId` unique)
- 작성자 = 예약한 client만, 본인만 수정/삭제
- `CANCELED` / `NO_SHOW` / `PENDING` / `RESERVED` → 작성 불가
- 트리거: `COMPLETED` → client에 `REVIEW_REQUEST` / 리뷰 작성 → 해당 designer에 `REVIEW_CREATED`

---

## 10. 알림 (앱 내)

| Type | 트리거 | 수신자 |
| --- | --- | --- |
| `RESERVED` | 예약 확정 | client + 해당 designer |
| `UPDATED` | 예약 수정 | client + 해당 designer |
| `CANCELED` | 취소 | client + 해당 designer |
| `REMINDER` | 예약 **24시간 전** | client |
| `REVIEW_REQUEST` | `COMPLETED` 후 | client |
| `REVIEW_CREATED` | 리뷰 작성 완료 | designer |
| `GENERAL` | admin 공지 | admin이 선택한 대상 (전체 client / 전체 designer 등) |

- 카카오 알림: **later / out of scope v1**

---

## 11. Admin

| 항목 | 결정 |
| --- | --- |
| 초대 토큰 만료 | 7일 |
| 디자이너·프로필 승인/거부 | **없음** |
| 정지 효과 | 로그인 차단 + 재가입 불가 + 시작 전 예약 일괄 취소 (CLIENT·DESIGNER 공통, OD-1·OD-15) |
| 회원 목록의 탈퇴 회원 | 기본 제외. 탈퇴 필터로만 조회 (익명화된 값) |

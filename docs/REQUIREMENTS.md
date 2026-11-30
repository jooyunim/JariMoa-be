# 요구사항 (v1)

## 1. 목표

고객에게는 미용실 예약을 더 쉽게, 사업자(owner)에게는 더 나은 예약·운영 시스템을 제공한다.

| 우선순위 | 범위 |
| --- | --- |
| **Must** | 고객 예약·결제·취소 / owner 가게 등록·예약 조회·취소 / admin 최소 기능 |
| **Should** | 리뷰 |
| **Out of scope (v1)** | 카카오 알림, 실시간 채팅, 멤버십, 쿠폰, 잔금 온라인 결제 |

알림: **앱 내 알림 must** → 카카오 알림은 later.

---

## 2. 역할 (Role)

| Role | 설명 |
| --- | --- |
| `CLIENT` | 고객. 예약·결제·취소·리뷰 |
| `OWNER` | 사업자. 가게(여러 개) 등록·운영, 예약 조회/취소, 정산·리뷰 확인 |
| `ADMIN` | 관리자. 초대 가입, 회원 조회/정지, 전체 공지 |

> 현재 Prisma `Role`은 `CLIENT / DESIGNER / ADMIN`이다. 목표 모델은 **`CLIENT / OWNER / ADMIN`** 이며, 미용사는 가게에 속한 리소스(Designer/Staff)로 둔다. (스키마 마이그레이션 필요)

---

## 3. 인증 플로우

공통: `deletedAt != null` → 로그인 거부. `suspendedAt != null` → 로그인 거부(“정지된 계정입니다.”).

### 3.1 CLIENT

1. 회원가입: 이메일, 비밀번호, 비밀번호 확인, 이름, 닉네임, 휴대전화
2. 로그인

### 3.2 OWNER

1. 회원가입: 이메일, 비밀번호, 비밀번호 확인, 이름, 휴대전화
2. 로그인
3. 가게 등록 (여러 개 가능)

### 3.3 ADMIN

1. Resend 초대
2. 회원가입: 이메일, 비밀번호, 비밀번호 확인, 이름
3. 로그인
4. 초대 토큰 만료: **7일**

---

## 4. 계정 규칙

| 항목 | 규칙 |
| --- | --- |
| 휴대전화 | **중복 불가** (본인 인증·알림·계정 찾기) |
| 닉네임 | **중복 허용** (표시용) |
| Soft delete | `deletedAt` 사용 |

### 탈퇴

- 같은 이메일/휴대전화로 **재가입 허용**
- 기존 행은 새 user가 아니라 **기존 row 익명화 + soft delete** 후, 재가입 시 **새 user 생성**

탈퇴 시 필드 처리:

```
phoneNumber = deleted_{userId}
email       = deleted_{userId}@deleted.local
password    = 랜덤 hash
deletedAt   = now
```

### 정지 (Admin)

- 로그인 불가
- **재가입 불가** (동일 이메일/휴대전화 차단)
- 안내: “정지된 계정입니다.”

**미결 (Open):** 정지 시 진행 중 예약을 전부 취소할지, 로그인 차단만 할지 → [OPEN-DECISIONS.md](./OPEN-DECISIONS.md)

**가게 승인/거부:** **없음** (owner 가입 후 바로 가게 등록 가능)

---

## 5. 인가 (권한)

### CLIENT

- 본인 예약만 조회/취소
- 본인 리뷰만 작성·수정·삭제
- 플로우: 가게 리스트 → 가게 정보 → 예약 → 시간(달력) / 시술(리스트) → 미용사 선택 → 예약금 결제 → 확정 → 알림  
  → 취소: 마이페이지 → 취소 → 확인 모달 → 완료 → 알림

### OWNER

- 본인 가게 예약만 조회/취소
- 가게 정보 등록/수정
- 날짜별 예약 확인, 월별 예약 건수·예약금 정산 조회
- 리뷰 확인
- 취소는 **정책과 무관하게 항상 가능** (샵 사정), 환불 기본 100%, client에 `CANCELED` 알림

### ADMIN

- 전체/대상 공지 (`GENERAL`)
- client/owner 회원 리스트 조회·정지

---

## 6. 예약·슬롯 규칙

### 6.1 기본

| 항목 | 규칙 |
| --- | --- |
| 슬롯 단위 | 미용사별 **30분** (시술 소요에 따라 N슬롯 점유) |
| 선택 순서 | **가게 → 미용사 → 시간/시술** (시간=달력, 시술=리스트) |
| 슬롯 생성 | 영업시간으로 자동 생성. owner가 수동 on/off로 닫을 수 있음 |
| 연속 점유 | 시술 60분 → 슬롯 2개 점유 |
| 예약 마감 | 예약 **시작 시각 30분 전**까지 신청 가능 |
| 영업시간 | 예약 구간 전체가 영업시간 안에 포함되어야 함 |
| 시작 시각 | 30분 단위만 허용 |

### 6.2 동시성 (더블부킹 방지)

결제 중 **임시 홀드(`HELD`)** + 낙관적 락(`version`).

| 단계 | 동작 |
| --- | --- |
| 점유 | N슬롯 `AVAILABLE` → `HELD` (`heldUntil = now+5m`, `version++`), `Reservation PENDING` 생성, `slot.reservationId` 연결 |
| 결제 성공 | `Reservation RESERVED` + N슬롯 `RESERVED` (`version++`) |
| 결제 실패 / 만료 | N슬롯 `AVAILABLE` + `Reservation CANCELED` (`version++`) |
| 취소 | `Reservation CANCELED`, N슬롯 `AVAILABLE` |

동시 요청:

1. A 점유 성공: `HELD / v1` + Reservation PENDING  
2. B 점유 시도: `WHERE version = 기대값` UPDATE 행 0 → 실패, Reservation 없음  
3. A 결제 성공: `RESERVED / v2` 또는 실패 시 `AVAILABLE / v2`

만료 처리:

1. **스케줄러** (1분): `heldUntil < now` 인 HELD → AVAILABLE  
2. **Lazy 만료** (슬롯 조회 시 만료면 AVAILABLE) — 보조

**한 트랜잭션에 묶을 것**

- 점유: N슬롯 HELD + Reservation PENDING  
- 성공: Reservation RESERVED + N슬롯 RESERVED  
- 만료/실패: 슬롯 AVAILABLE + Reservation CANCELED  

---

## 7. 예약 상태 전이

```
PENDING → RESERVED → COMPLETED
                   → NO_SHOW
                   → CANCELED
PENDING → CANCELED   (결제 실패·홀드 만료·취소)
```

| 상태 | 의미 |
| --- | --- |
| `PENDING` | 결제/홀드 중 |
| `RESERVED` | 예약 확정 |
| `COMPLETED` | 이용 완료 (리뷰 작성 가능) |
| `NO_SHOW` | 노쇼 (owner 수동, 리뷰·예약금 환불 없음) |
| `CANCELED` | 취소 |

추가 규칙:

- 노쇼 처리 주체: **owner (수동)**
- `COMPLETED` ↔ `NO_SHOW`: owner가 **당일 23:59까지** 상호 변경 가능
- 종료 시각 + 버퍼 **30분** 후: **자동 COMPLETED**
- 이력: `ReservationStatusHistory`에 from/to, changedBy, reason 기록

> **폐기된 구 정책:** “미용사 승인 후 확정 / REJECTED”. v1 확정 기준은 **예약금 결제 성공 → RESERVED**. 스키마의 `REJECTED`는 제거 또는 미사용.

---

## 8. 취소·환불

가게별 `CancelPolicy`.

| Policy | client 취소 | 환불 |
| --- | --- | --- |
| `ALWAYS` | 즉시 가능 | 예약금 100% |
| `BEFORE_DAYS` | `cancelBeforeDays` 이전만 즉시 취소·환불. 이후는 `NO_REFUND`와 동일 | 기간 내 100% / 이후 환불 없음 |
| `NO_REFUND` | 취소 가능 | 환불 없음 |
| `MANUAL` | client는 **취소 요청만** | 환불 금액은 owner가 선택 (전액 / 부분 / 없음). 가게 상세에 취소 안내 문구 표시 |

### Owner 취소

- 정책과 무관하게 **항상 가능**
- 환불 기본 **100%** (고객 귀책 아님)
- client에게 `CANCELED` 알림

취소·상태 변경·슬롯 해제는 **트랜잭션**, 알림은 **성공 후** 발송.

---

## 9. 리뷰 (Should)

- `COMPLETED` 이후만 **1회** 작성
- 예약 1건당 리뷰 1개 (`reservationId` unique)
- 작성자 = 예약한 client만, 본인만 수정/삭제
- `CANCELED` / `NO_SHOW` / `PENDING` / `RESERVED` → 작성 불가
- 트리거: `COMPLETED` → client에 `REVIEW_REQUEST` / 리뷰 작성 → owner에 `REVIEW_CREATED`

---

## 10. 알림 (앱 내)

| Type | 트리거 | 수신자 |
| --- | --- | --- |
| `RESERVED` | 예약 확정 | client + 해당 store owner |
| `UPDATED` | 예약 수정 | client + 해당 store owner |
| `CANCELED` | 취소 | client + 해당 store owner |
| `REMINDER` | 예약 **24시간 전** | client |
| `REVIEW_REQUEST` | `COMPLETED` 후 | client |
| `REVIEW_CREATED` | 리뷰 작성 완료 | owner |
| `GENERAL` | admin 공지 | admin이 선택한 대상 (전체 client / 전체 owner 등) |

- ~~예약 24시간 전 → `REVIEW_REQUEST`~~ → **`REMINDER`**
- 카카오 알림: **later / out of scope v1**

---

## 11. Admin

| 항목 | 결정 |
| --- | --- |
| 초대 토큰 만료 | 7일 |
| 가게 승인/거부 | **없음** |
| 정지 효과 | 로그인 차단 + 재가입 불가. 예약 일괄 취소 여부는 **미결** |

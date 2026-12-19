# 미결 사항 (Open Decisions)

문서화 시 요구사항·구 설계·현재 스키마가 충돌한 부분.  
**권장안을 적어 두었으니 확정하면 REQUIREMENTS / DATABASE / API_SPEC에 반영.**

---

## OD-1. Admin 정지 시 진행 중 예약

| 옵션 | 내용 |
| --- | --- |
| A | 로그인 차단만. 기존 RESERVED는 유지 (designer/시스템이 별도 처리) |
| B | 정지와 동시에 해당 user의 PENDING/RESERVED 전부 CANCELED + 슬롯 해제 + 알림 |
| **DESIGNER 정지** | **확정: B 변형 (시작 전 예약만)** — 시작 전 `RESERVED` 일괄 취소 + 슬롯 해제 + 고객 알림 → [OD-15](#od-15-디자이너-노출-상태-inactive정지탈퇴) |
| **CLIENT 정지** | **확정: B 변형 (시작 전 예약만 일괄 취소)** — 아래 표. 이미 시작·종료된 예약은 취소하지 않는다 |

정지된 고객은 로그인할 수 없어 직접 취소·변경을 못 하고, 예약을 남겨 두면 노쇼가 되어 디자이너가 그 시간을 쓸 수 없다. 그래서 디자이너 정지와 같은 규칙을 쓰고, 받는 사람·이력 주체만 다르게 한다.

| 항목 | CLIENT 정지 (확정) |
| --- | --- |
| 트랜잭션 | 정지(`suspendedAt`)와 아래 처리를 **한 트랜잭션** |
| 취소 대상 | 해당 고객의 `startAt`이 **현재 이후**인 `RESERVED` (later `PENDING` 포함). 이미 시작·종료된 예약은 그대로 두고 완료/노쇼로 처리 |
| 처리 | `CANCELED` + 슬롯 해제 + 상태 이력 + 알림 |
| 상태 이력 | `changedById` = 정지한 **ADMIN**, `reason` = 정지. 고객 취소(고객 귀책)로 집계하지 않는다 |
| 알림 | 해당 예약의 **디자이너**에게 `CANCELED` 알림 (일정 변경). 고객은 로그인할 수 없으므로 고객 알림은 보내지 않는다 |
| 취소 정책 | 적용하지 않음 (관리자 조치). 환불은 결제 도입 시(later) |
| 되돌리기 | 정지를 해제해도 취소된 예약은 복구하지 않는다 |
| 동시성 | 정지 중 그 고객의 예약 생성이 새어 들어오지 않게 막는다 (예: User 행 잠금). 방식은 구현 시 결정 |

상태: **확정 (DESIGNER → OD-15, CLIENT → 위 표)** / 정지 API는 미구현

---

## OD-2. Role: DESIGNER 1프로필 (제품 확정)

| 확정 | 비범위 |
| --- | --- |
| `Role.DESIGNER` + Designer **1프로필** (사업 단위 = 디자이너) | `Role.OWNER`, Store 다중, 가게 소속 미용사 리소스 |

**제품 확정:** OWNER/Store로 가지 않는다. 스케줄·Slot·예약 모두 Designer 1인 모델.  
문서·구현·모듈 설계에 OWNER/Store를 later로도 끌어오지 않음. (구 초안의 OWNER 언급은 폐기.)

상태: **확정 (Designer 1프로필 only)**

---

## OD-3. 예약 확정 방식

| 구 설계 (ERD 메모) | 현재·신규 규칙 |
| --- | --- |
| PENDING → 미용사 승인 → RESERVED / REJECTED | **가능하면 자동 확정.** 승인/`REJECTED` 없음 |

- **결제 전:** 검증 통과 → `RESERVED`
- **결제 후:** PENDING(홀드) → 결제 성공 → `RESERVED`

**문서 확정:** 자동 확정. `REJECTED` 제거 또는 미사용.

상태: **확정 (자동 확정)**

---

## OD-4. 취소 정책

| 구 설계 | 신규 규칙 |
| --- | --- |
| 승인 후 고객 취소 = 시작 24h 전까지만 | **디자이너별** `CancelPolicy` (ALWAYS / BEFORE_DAYS / NO_REFUND / MANUAL) |

**문서 확정:** CancelPolicy. Designer에 `cancelPolicy` / `cancelBeforeDays` / `cancelNotice` 반영됨. 환불·MANUAL resolve는 later.

상태: **확정 (CancelPolicy, 디자이너 단위) — 스키마 반영**

---

## OD-5. Designer 로그인 계정 여부

| 확정 | 내용 |
| --- | --- |
| Designer 로그인 | Designer = `User(role=DESIGNER)` 1:1. **로그인 계정 있음** |

**제품 확정:** [OD-2](#od-2-role-designer-1프로필-제품-확정) — OWNER 없음. Owner-only 로그인 모델 검토 안 함.

상태: **확정 (Designer 로그인)**

---

## OD-6. 예약금 비율·금액 산정

시술가 대비 예약금 %인지, 디자이너/시술별 고정액인지.

상태: **보류 (later)** — 결제(Payment) 도입을 미루기로 했으므로 지금 정하지 않는다. 결제 도입 시 결정.

---

## OD-7. API 경로 prefix

초안에 `/auth`, `/account`, `/stores` 혼용.  
기존 메모의 `/account/signup` vs `/auth/signup`.

**확정:** 인증은 `/auth/*`, 프로필·탈퇴는 `/account/*`. Store 경로 없음 ([OD-2](#od-2-role-designer-1프로필-제품-확정)).  
현재 사용자 조회는 **`GET /auth/me`만** (`GET /account/me` 없음).

상태: **확정**

---

## OD-8. 인증 및 역할 분리 (CLIENT / DESIGNER / ADMIN)

회원가입·로그인 및 역할별 인가를 구현한다.

| 옵션 | 내용 |
| --- | --- |
| A | 인증·role middleware 없이 FE UI 전환만 (구 데모안 — 폐기) |
| **B** | **회원가입·로그인 + HttpOnly Cookie + Express auth/role middleware (`CLIENT`/`DESIGNER`/`ADMIN` 분리)** |

**확정:** **B**.  
`CLIENT` / `DESIGNER` / `ADMIN` 역할을 나눠 회원가입·로그인·인가를 구현한다.  
구현 세부: [OD-12](#od-12-인증인가-구현-세부).

상태: **확정 (B)**

---

## OD-9. 예약 생성 검증 세부 (구간·점유·스케줄·TZ·code)

면접/구현 전 확정. 본문 SSOT는 [ARCHITECTURE.md](./ARCHITECTURE.md) §6, [REQUIREMENTS.md](./REQUIREMENTS.md) §6.1, [API_SPEC.md](./API_SPEC.md) `POST /reservations`.

| 항목 | 확정 |
| --- | --- |
| 구간 | `[start, end)` · 맞닿기 허용 · 겹침 식 위 문서 |
| 마감 | 딱 30분 전 포함 허용 · 과거 거절 |
| 점유 | `RESERVED` + later `PENDING` · `CANCELED`/soft delete 비점유 · 완료/노쇼 목록 제외 |
| 스케줄 | Exception이 weekly 덮어씀 · Block 추가 차단 · 구간 전체 |
| TZ | timestamptz=절대시각(UTC). 영업 Time은 KST 명시 변환. 서버 now |
| `DESIGNER_NOT_AVAILABLE` | 없음·삭제·INACTIVE·정지·탈퇴 **통합**(고객 API). 세분은 어드민 later |
| 소유 | 앱 검증 + DB 복합 FK `(serviceId, designerId) → Service(id, designerId)` |
| 탈퇴·정지×생성 | 디자이너가 정지·탈퇴면 생성 거절 (`DESIGNER_NOT_AVAILABLE`) → [OD-15](#od-15-디자이너-노출-상태-inactive정지탈퇴) |
| 동시성 원자적 방지 | **→ [OD-11](#od-11-예약-동시성-제어-slot--낙관적-락)** |

상태: **확정 (검증 규칙) / 탈퇴·정지 시 예약 처리 확정 → [OD-1](#od-1-admin-정지-시-진행-중-예약)·[OD-15](#od-15-디자이너-노출-상태-inactive정지탈퇴) / 동시성은 OD-11**

---

## OD-10. 스케줄 쓰기 정합성 (예외·CalendarBlock 등록)

예약 **생성** 검증(§읽기)과 별개. 디자이너가 weekly / exception / block을 **등록·수정**할 때 규칙을 정한다. 본문: [REQUIREMENTS.md](./REQUIREMENTS.md) §6.4, [ARCHITECTURE.md](./ARCHITECTURE.md) §6.4·§6.7, [API_SPEC.md](./API_SPEC.md) Designer 스케줄 API.

| 항목 | 확정 |
| --- | --- |
| ScheduleException 중복 | 같은 `(designerId, date)`는 스키마 `@@unique`로 1건. API는 **upsert**(덮어쓰기) |
| CalendarBlock 구간 겹침 | 동일 디자이너 블록끼리 겹침 **거절** (`409 CALENDAR_BLOCK_CONFLICT`) |
| CalendarBlock 시각 | `startAt`/`endAt`은 **30분 격자**에 맞춤. 불일치 → `400 VALIDATION_FAILED` |
| Exception ↔ Block | `CLOSED`·영업시간 밖 구간에도 블록 **등록 허용**(대상 Slot 없으면 Block만 저장 → 이후 칸 생기면 `BLOCKED`). **기존 예약과 구간이 겹치면 거절**(Slot 유무 무관) → [OD-11](#od-11-예약-동시성-제어-slot--낙관적-락) |
| Weekly ↔ Exception 쓰기 | 예외가 있는 요일의 weekly 수정도 **허용**. 예외가 그날 weekly를 덮어쓰므로 충돌하지 않음 |
| 차단 등록 ↔ 예약 경쟁 | 대상 칸에 `RESERVED`/`BLOCKED`가 하나라도 있으면 **전체 거절**. 모두 `AVAILABLE`일 때만 `AVAILABLE → BLOCKED` (`version++`). 부분 차단 금지. **Block 저장 + Slot 변경 = 단일 트랜잭션** |
| 차단 중복 원자성 | 겹침 **거절**. 동시 등록은 디자이너 행 `FOR UPDATE`로 직렬화 (Exclusion 미사용) → OD-11 |
| 차단 해제 | 덮는 `BLOCKED` 칸: 영업시간 안이면 `AVAILABLE`(`version++`), 밖이면 삭제. Slot↔Block은 `Slot.calendarBlockId` FK → OD-11 |

Slot 동기화·스케줄↔예약: [OD-11](#od-11-예약-동시성-제어-slot--낙관적-락).

상태: **확정** (스케줄 쓰기·CalendarBlock 규칙·원자성·예약겹침·Slot연결 포함)

---

## OD-11. 예약 동시성 제어 (Slot + 낙관적 락)

동일 디자이너 시간 구간의 더블부킹을 막는다. 검증 규칙(구간·점유)은 [OD-9](#od-9-예약-생성-검증-세부-구간점유스케줄tzcode). 본문: [REQUIREMENTS.md](./REQUIREMENTS.md) §6.3, [ARCHITECTURE.md](./ARCHITECTURE.md) §6.6, [DATABASE.md](./DATABASE.md) Slot.

검토한 대안(요약): check-then-insert / Exclusion Constraint / 비관적 락·advisory / SERIALIZABLE / Redis / Slot+낙관락 / 작성 큐.

| 옵션 | 내용 |
| --- | --- |
| A | 앱 check-then-insert만 |
| B | PostgreSQL Exclusion (`tstzrange`) |
| C | 비관적 락 / advisory lock |
| D | `SERIALIZABLE` |
| E | Redis 분산 락 |
| **F** | **`Slot` + `version` 낙관적 락** |
| G | 디자이너별 작성 큐 |

**확정:** **F**.

- 점유 단위: 디자이너별 30분 `Slot` row. 시술 길이에 따라 N슬롯.
- 경쟁: `UPDATE … WHERE id=? AND version=? AND status=AVAILABLE` 실패 → `409 RESERVATION_TIME_CONFLICT`.
- **결제 전:** `AVAILABLE → RESERVED` (홀드 생략).
- **결제 later:** `AVAILABLE → HELD`(`heldUntil`) → 성공 시 `RESERVED` / 만료·실패 시 `AVAILABLE`.
- **격리 수준:** PostgreSQL 기본값(`READ COMMITTED`) 유지. 조건부 `UPDATE`가 최신 커밋 행을 재평가해 충돌 시 영향 행 `0`으로 처리되므로 충분하며, `REPEATABLE READ` 이상은 직렬화 에러 처리·운영 비용이 추가되어 사용하지 않는다.
- 비관락·SERIALIZABLE 본방어 제외 (대기 후 탈락 UX). Exclusion은 Prisma 비네이티브·이중 모델 회피.

**Slot 운영·정합성 정책 (확정 — `BLOCKED`·`CHECK` 마이그레이션 적용 완료, API·배치 구현 예정):**
- **날짜 범위 (KST, D+0=오늘):** 고객 예약 가능 = D+0 ~ D+55 (56일). Slot 사전 생성 = D+0 ~ D+57 (58일, 여유 2일).
- **30분 격자·구간 비겹침:** 앱 검증 + PostgreSQL `CHECK` 제약 (`slot_30min_grid_check`: `startAt` 00/30분·0초, `endAt = startAt + 30m`, raw migration 적용). 격자 강제 + `@@unique([designerId, startAt])`로 비겹침 보장. 조회·차단·취소는 이 복합 유니크 인덱스를 사용하며, 추가 인덱스는 병목 확인 전까지 두지 않음. **밀리초:** CHECK는 현행 유지. 앱에서 시각을 격자(밀리초 0)로 맞춤. migration으로 밀리초까지 강제하지 않음.
- **시술 소요 시간:** 30분 배수만 허용 (`durationMinutes > 0 && durationMinutes % 30 === 0`).
- **Slot 생성·동기화:** 스케줄 등록·수정 시 58일 범위를 **즉시** 맞춘다 (스케줄 저장 + Slot 갱신 = **단일 DB 트랜잭션**). 매일 **KST 02:00** 배치는 실행일 기준 D+0~D+57에서 **없는 칸만** `INSERT ... ON CONFLICT DO NOTHING` (멱등). 신규 INSERT와 기존 상태 갱신은 분리.
- **스케줄 변경 시 기존 Slot:** 새 영업시간 안·칸 없음 → 생성(활성 Block이 덮으면 `BLOCKED`). 안·칸 있음 → 유지. 밖·`AVAILABLE` → **삭제** (`status = AVAILABLE` 조건). 밖·`RESERVED`/`BLOCKED` → 유지. `BLOCKED`는 CalendarBlock 전용(영업시간 축소용 별도 상태 없음).
- **스케줄 변경 ↔ 예약 생성:** 디자이너 행 `FOR UPDATE` 등 **추가 직렬화 없음**. Slot 삭제↔조건부 UPDATE 경쟁과 “밖 `RESERVED` 유지” 정책으로 처리. (예약 경로에 스케줄용 비관적 락을 걸지 않음.)
- **영업시간 축소 시 기존 예약:** 자동 취소 안 함. `RESERVED` 유지 + 디자이너에게 안내해 직접 취소·조율.
- **CalendarBlock ↔ Slot:** [OD-10](#od-10-스케줄-쓰기-정합성-예외calendarblock-등록). `BLOCKED`는 CalendarBlock 전용. 등록은 전부 아니면 전무. **CalendarBlock 저장 + Slot 상태 변경 = 단일 트랜잭션.** 중복 구간 거절. **동시 등록 원자성:** 디자이너 행 `FOR UPDATE`로 차단 등록 직렬화 (Exclusion 미사용). **영업시간 밖 Block:** Slot 유무와 관계없이 기존 예약과 구간이 겹치면 거절. **연결:** `Slot.calendarBlockId` FK (`reservationId`와 대칭). 구현 시 스키마·migration 반영.
- **과거 예약 Slot:** `COMPLETED`/`NO_SHOW` 예약의 Slot은 `RESERVED`로 유지(점유 이력).
- **사후 정합성 점검 (Reconciliation Job):** 매일 **KST 03:00** Read-Only 탐지·알림. 02:00 Slot 생성 배치 성공 여부를 함께 확인. 불변식: 예약 구간과 Slot 시간·`designerId`·`reservationId`(실존·일치)·상태 검증(개수만이 아님), `CANCELED`/`REJECTED`의 미해제 Slot, `RESERVED`인데 `reservationId IS NULL`, `AVAILABLE`/`BLOCKED`에 `reservationId` 잔존, `BLOCKED`인데 `calendarBlockId` 없거나 해당 Block 없음·불일치, `AVAILABLE`이 영업시간 밖이거나 Block에 덮임. 결제 later 시 `HELD` 만료 누락 등 추가·주기 단축 검토.

상태: **확정** (Slot + 낙관적 락 + 운영 정책·위 구현 전 결정 포함). `BLOCKED`·`CHECK`·`calendarBlockId` 마이그레이션 적용됨. 차단 API·Slot 동기화·배치는 구현 예정. 결제는 HELD later.

---

## OD-12. 인증/인가 구현 세부

[OD-8](#od-8-인증-및-역할-분리-client--designer--admin) B의 구현 계약. 본문: [ARCHITECTURE.md](./ARCHITECTURE.md) §5, [API_SPEC.md](./API_SPEC.md) §1, [DATABASE.md](./DATABASE.md).

### 토큰·세션

| 항목 | 확정 |
| --- | --- |
| 토큰 | access JWT + refresh JWT |
| Cookie | `access_token`, `refresh_token` (HttpOnly). 둘 다 `Path=/` — FE proxy가 페이지 요청마다 access 만료를 보고 리다이렉트 없이 바로 갱신한다. 예전 `Path=/auth` refresh 쿠키는 발급·삭제 때 함께 지운다 |
| TTL | access **15m**, refresh **7d** |
| refresh 저장 | `RefreshSession.tokenHash` (SHA-256). 로그아웃·탈퇴·로테이션 시 폐기 |
| refresh 로테이션 | `/auth/refresh`마다 기존 세션 revoke(`replacedById`=새 세션) + 새 refresh 발급 |
| 로테이션 유예 | 로테이션으로 폐기된 refresh도 **10초** 안에는 새 세션을 발급 (동시 갱신: 여러 탭·prefetch). 후속 세션 체인 끝이 살아 있을 때만 — 로그아웃·전체 폐기 이후는 거절. 갱신 실패 시 BE는 쿠키를 지우지 않는다 (먼저 성공한 요청의 쿠키를 덮지 않도록) |
| JWT payload | `sub`(userId), `role` only |

### Cookie·CORS

| 항목 | 확정 |
| --- | --- |
| SameSite / Secure | 기본 **`None` + `Secure`** (BE/FE 분리 origin). `COOKIE_SAME_SITE`로 오버라이드 가능 |
| CORS | `credentials: true` + `FE_ORIGINS` allowlist (콤마 구분) |
| Domain | 미설정(호스트 기본). 배포 시 필요하면 `COOKIE_DOMAIN` |

### 회원가입·역할

| 항목 | 확정 |
| --- | --- |
| CLIENT/DESIGNER | `POST /auth/signup` body `role: CLIENT \| DESIGNER` |
| ADMIN | Public signup 거부. `AdminInvite` 수락만 |
| email | **1 email = 1 User = 1 role** (겸업 불가) |

### User.phoneNumber

| 항목 | 확정 |
| --- | --- |
| 스키마 | `phoneNumber String? @unique` (**nullable**) |
| CLIENT/DESIGNER | Zod 필수 |
| ADMIN | null 허용 |

### AdminInvite·첫 ADMIN

| 항목 | 확정 |
| --- | --- |
| 모델 | `AdminInvite` (email, tokenHash, invitedById, expiresAt 7d, acceptedAt) |
| 토큰 전달 | 메일 링크 쿼리 (`?token=`). `RESEND_API_KEY` 없으면 서버 로그(개발) |
| 재초대 | 동일 email의 미수락 초대가 있으면 **덮어쓰기**(새 토큰·만료) |
| 첫 ADMIN | `npm run seed:admin` + `ADMIN_BOOTSTRAP_*` env (chicken-egg 해소) |

### 비밀번호

| 항목 | 확정 |
| --- | --- |
| 해시 | **bcrypt** cost **12** |
| 정책 | 최소 **8자**. v1 복잡도 규칙 없음 |
| 응답 | password 필드 절대 미반환 |

### Middleware·계정 UX

| 항목 | 확정 |
| --- | --- |
| 미들웨어 | `requireAuth` + `requireRole(...roles)` |
| 매 요청 | JWT 검증 후 DB에서 `deletedAt`/`suspendedAt` **재확인** |
| 현재 사용자 | `GET /auth/me` only |
| DESIGNER 가입 직후 | 프로필 없이 로그인 허용. `Designer.nickname`은 `POST /designers`에서 |
| User.nickname | **필수** (CLIENT/DESIGNER 가입). ADMIN은 초대 수락·시드 시 `name`으로 채움. 리뷰 공개 표시용 |

### Auth 에러 code

| code | HTTP |
| --- | --- |
| `INVALID_CREDENTIALS` | 401 (이메일/비번 구분 노출 없음) |
| `ACCOUNT_DELETED` | 401 |
| `ACCOUNT_SUSPENDED` | 401 |
| `EMAIL_ALREADY_EXISTS` | 409 |
| `PHONE_ALREADY_EXISTS` | 409 |
| `INVITE_INVALID` | 400 |
| `INVITE_EXPIRED` | 400 |

정지 시 진행 중 예약 처리는 [OD-1](#od-1-admin-정지-시-진행-중-예약) (auth와 분리, 확정).

상태: **확정**

---

## OD-13. 채팅·문의 (later)

| 구분 | 확정 |
| --- | --- |
| CLIENT ↔ DESIGNER | **실시간 채팅** (later). 예약·시술 관련 상호 소통 |
| Admin 문의 | **비실시간** 문의 플로우 (later). 문의 등록 → admin 답변 → 앱 내 알림. 실시간 채팅창 아님 |
| v1 | 채팅·문의 **미구현** (out of scope) |

상태: **확정 (later 범위만)**. 스키마·API·채널(WebSocket 등)은 도입 시 결정.

---

## OD-14. 공개 스케줄 조회·취소 기한 범위

`GET /designers/:id/schedule-exceptions`(Public)와 `PATCH /designers/:id` 취소 정책 입력값의 범위를 정한다.

| 항목 | 확정 |
| --- | --- |
| `ScheduleException.memo` 공개 여부 | **고객에게 공개되는 안내 문구**. 공개 GET 응답에 포함하고 FE 매장 탭에 표시한다. 디자이너 개인 메모 용도로 쓰지 않는다 (입력 UI에 "고객에게 보이는 문구" 안내) |
| 예외 조회 기간 상한 | `to - from` **최대 366일**. 초과 → `400 VALIDATION_FAILED` |
| `cancelBeforeDays` 범위 | **1~14일** (FE 셀렉트와 동일). 범위 밖 → `400 VALIDATION_FAILED` |

반영: [API_SPEC.md](./API_SPEC.md) Designer, [DATABASE.md](./DATABASE.md) ScheduleException, [REQUIREMENTS.md](./REQUIREMENTS.md) §8.

상태: **확정**

---

## OD-15. 디자이너 노출 상태 (INACTIVE·정지·탈퇴)

`Designer.status`의 `INACTIVE` 의미와, 고객 화면에서 숨길 디자이너 기준을 정한다.

| 상태 | 바꾸는 사람 | 고객 목록·상세 | 새 예약 | 관리자 회원 목록 |
| --- | --- | --- | --- | --- |
| `ACTIVE` | 기본값 | 노출 | 가능 | 노출 |
| `INACTIVE` | **디자이너 본인** (활동 중지·예약 받지 않음) | 숨김 | 거절 | 노출 |
| 정지 (User `suspendedAt`) | **관리자** | 숨김 | 거절 | **노출** (정지 표시) |
| 탈퇴 (Designer 또는 User `deletedAt`) | 본인 | 숨김 | 거절 | **기본 목록 제외**. 탈퇴 필터로만 조회 (익명화된 값) |

| 항목 | 확정 |
| --- | --- |
| 관리자 조치 | 디자이너 프로필만 내리는 별도 상태는 두지 않고 **User 정지**를 쓴다 (본인이 스스로 해제할 수 없음) |
| 고객 공개 조회 | `GET /designers` 목록·`totalCount`에서 제외. 상세·시술·영업시간·예외일 조회는 `404 DESIGNER_NOT_FOUND` (없는 디자이너와 구분하지 않음) |
| 예약 생성 | `404 DESIGNER_NOT_AVAILABLE` |
| 본인 관리 API | `INACTIVE`여도 본인은 프로필·스케줄 관리 가능 (정지·탈퇴는 로그인 단계에서 차단) |

### `INACTIVE` 전환·디자이너 정지 시 기존 예약

둘 다 "더 이상 예약을 받지 않음"이므로 같은 규칙을 적용한다. 상태 변경과 아래 처리는 **한 트랜잭션**.

| 항목 | 확정 |
| --- | --- |
| 취소 대상 | `startAt`이 **현재 이후**인 `RESERVED` (later `PENDING` 포함). 이미 시작·종료된 예약은 그대로 두고 완료/노쇼로 처리 |
| 처리 | `CANCELED` + 슬롯 해제 + 상태 이력 + 고객 취소 알림 |
| 상태 이력 | 활동 중지: `changedById` = 디자이너 본인, `reason` = 활동 중지. 정지: `changedById` = 정지한 **ADMIN**, `reason` = 정지 (CLIENT 정지와 같다 → [OD-1](#od-1-admin-정지-시-진행-중-예약)) |
| 취소 정책 | 적용하지 않음 (고객 귀책 없는 취소). 환불은 결제 도입 시(later) |
| 디자이너 확인 (`INACTIVE`) | 토글 전 "예약 N건이 취소됩니다" 확인 후 진행 |
| 되돌리기 | `ACTIVE`로 다시 바꾸거나 정지를 해제해도 취소된 예약은 복구하지 않는다 |
| 동시성 | 전환은 디자이너 행 `FOR UPDATE`. 예약 생성·일정 변경은 디자이너 행 `FOR SHARE` 후 상태 재확인 (잠금 대기 최대 3초, 넘으면 `409 RESERVATION_TIME_CONFLICT`) |

구현 상태:

- **구현됨 (BE):** `PATCH /designers/:id/status` (본인 `INACTIVE` 토글 + 시작 전 예약 일괄 취소), `GET /designers/me` (본인 프로필, `INACTIVE`여도 조회) → [API_SPEC.md](./API_SPEC.md)
- **미구현:** 관리자 정지 API (정지 시 위 취소 처리 포함). 구현 시 디자이너 행도 `FOR UPDATE`로 잠가 예약 생성과 직렬화한다
- **미구현 (FE):** 토글 화면·확인 모달, `/studio/schedule`의 본인 조회를 `GET /designers/me`로 전환 (현재는 공개 `GET /designers/:id`라 `INACTIVE`면 404)

### 탈퇴 시 미래 예약 (확정)

탈퇴한 계정은 다시 로그인할 수 없으므로 정지와 같이 **시작 전 예약을 일괄 취소**한다. 탈퇴 처리(익명화·`deletedAt`·세션 폐기)와 아래 처리는 **한 트랜잭션**.

| 항목 | CLIENT 탈퇴 | DESIGNER 탈퇴 |
| --- | --- | --- |
| 취소 대상 | 본인의 `startAt`이 **현재 이후**인 `RESERVED` (later `PENDING` 포함) | 본인 Designer의 `startAt`이 **현재 이후**인 `RESERVED` (later `PENDING` 포함) |
| 처리 | `CANCELED` + 슬롯 해제 + 상태 이력 + 알림 | 같음 |
| 상태 이력 | `changedById` = 탈퇴한 본인, `reason` = 탈퇴 | 같음 |
| 알림 | 해당 예약의 **디자이너**에게 `CANCELED` | 해당 예약의 **고객**에게 `CANCELED` |
| 취소 정책 | 적용하지 않음 (탈퇴를 막지 않는다). **취소 기한이 지난 예약도 탈퇴로 취소되는 것을 허용한다** (결제가 없어 실질 손해 없음). 결제 도입 시 위약금 우회 여부를 다시 검토 → [OD-6](#od-6-예약금-비율금액-산정) | 적용하지 않음 (고객 귀책 없는 취소) |
| 본인 확인 | 탈퇴 전 "예약 N건이 취소됩니다" 확인 후 진행 | 같음 |

- 이미 시작·종료된 예약은 그대로 둔다 (디자이너가 완료/노쇼 처리).
- **디자이너 프로필 삭제** (`DELETE /designers/:id`, 디자이너 본인 또는 ADMIN)도 DESIGNER 탈퇴와 같은 규칙을 적용한다. soft delete(`Designer.deletedAt`)와 예약 취소는 한 트랜잭션, 고객에게 `CANCELED` 알림. 상태 이력의 `changedById`는 삭제한 사람(본인 또는 ADMIN), `reason` = 프로필 삭제. 본인이 삭제할 때는 취소될 예약 건수를 확인한 뒤 진행.
- 동시성: 탈퇴 중 예약 생성이 새어 들어오지 않게 막는다 (예: User·Designer 행 잠금). 방식은 구현 시 결정.
- **미구현 (현재 코드와 차이):**
  - `POST /account/withdraw`·`DELETE /designers/:id`는 예약을 취소하지 않는다.
  - `withdrawUser`는 `email`·`phoneNumber`·`password`만 바꾸고, `name`·`nickname`·`description`과 DESIGNER의 Designer 프로필은 익명화하지 않는다 ([REQUIREMENTS.md](./REQUIREMENTS.md) 탈퇴 필드 처리).
  - 구현 시 **이미 탈퇴한 회원**(`deletedAt != null`)에게도 같은 익명화를 적용하는 1회성 정리(backfill)를 함께 실행한다.

### 관리자 회원 목록의 탈퇴 회원 (확정)

탈퇴 회원 정보는 개인정보와 연결되므로 기본 목록에서는 보이지 않게 한다.

| 항목 | 확정 |
| --- | --- |
| 기본 목록 | 탈퇴(`deletedAt`) 회원 **제외**. 정지 회원은 포함 (정지 표시) |
| 탈퇴 필터 | `GET /admin/users?status=withdrawn`일 때만 **탈퇴 회원만** 조회 (분쟁 대응·과거 예약 확인용) |
| 노출 값 | 탈퇴 시 익명화된 값만 남는다 → [REQUIREMENTS.md](./REQUIREMENTS.md) 탈퇴 필드 처리 (`name`·`nickname`도 익명화, DESIGNER는 Designer 프로필도 익명화) |

반영: [API_SPEC.md](./API_SPEC.md) Designer·에러 코드·Admin, [DATABASE.md](./DATABASE.md) Designer.

상태: **확정 (노출·예약 기준, 전환 시 기존 예약 취소, 관리자 목록의 탈퇴 회원, 탈퇴·프로필 삭제 시 미래 예약 취소)** / 구현: 본인 `INACTIVE` 토글·`GET /designers/me` / 미구현: 관리자 정지 API, 탈퇴·프로필 삭제 시 예약 취소, 탈퇴 익명화 필드 확장

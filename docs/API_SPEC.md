# API Spec (v1 초안)

권한: `Public` / `CLIENT` / `DESIGNER` / `ADMIN` / `AUTH`(로그인)  
베이스: Express + HttpOnly Cookie auth/role middleware (`CLIENT`/`DESIGNER`/`ADMIN` 분리 → [OD-8](./OPEN-DECISIONS.md), [OD-12](./OPEN-DECISIONS.md)).  
Auth 모듈 구현. 나머지 경로·권한은 초안.

> **SSOT:** Designer 1프로필. OWNER/Store API **비범위** ([OD-2](./OPEN-DECISIONS.md)).

---

## 응답 형식

성공·실패 공통 envelope. FE는 `code`로 분기·i18n하고, `message`는 한국어 보조 문구(로그/디버깅).

### 성공

```json
{
  "success": true,
  "code": "DESIGNER_LIST_OK",
  "message": "디자이너 목록을 불러왔습니다.",
  "data": {}
}
```

### 실패

`AppError(message, status, code)` → error middleware.

```json
{
  "success": false,
  "code": "DESIGNER_NOT_FOUND",
  "message": "디자이너를 찾을 수 없습니다."
}
```

예상 밖 예외: HTTP 500, `code: "INTERNAL_ERROR"`.

### HTTP status (확정)

FE는 `code`로 분기·i18n. status는 범주만 맞춘다. `AppError`에 넣을 때 이 표를 따른다.

| HTTP | 언제 |
| --- | --- |
| 200 | 조회·수정·삭제 성공 |
| 201 | 생성 성공 |
| 400 | 입력 형식·필수값 (Zod 등) |
| 401 | 미인증 |
| 403 | 권한 없음 |
| 404 | 리소스 없음 |
| 409 | 충돌 (예약 시간 겹침 등) |
| 500 | 예상 밖 서버 오류 |

### code (현재 구현)

| code | HTTP | 설명 |
| --- | --- | --- |
| `DESIGNER_LIST_OK` | 200 | 디자이너 목록 |
| `DESIGNER_GET_OK` | 200 | 디자이너 상세 |
| `DESIGNER_CREATED` | 201 | 디자이너 등록 |
| `DESIGNER_UPDATED` | 200 | 디자이너 수정 |
| `DESIGNER_ME_OK` | 200 | 본인 디자이너 프로필 조회 |
| `DESIGNER_STATUS_UPDATED` | 200 | 디자이너 활동 상태 변경 (`ACTIVE`/`INACTIVE`) |
| `DESIGNER_DELETED` | 200 | 디자이너 삭제 |
| `SERVICE_LIST_OK` | 200 | 시술 목록 |
| `SERVICE_CREATED` | 201 | 시술 등록 |
| `SERVICE_UPDATED` | 200 | 시술 수정 |
| `SERVICE_DELETED` | 200 | 시술 soft delete |
| `SERVICE_NOT_FOUND` | 404 | 시술 없음·삭제 |
| `VALIDATION_FAILED` | 400 | Zod 등 입력 검증 실패 |
| `UNAUTHORIZED` | 401 | 미인증 |
| `FORBIDDEN` | 403 | 권한 없음 |
| `INVALID_CREDENTIALS` | 401 | 이메일/비밀번호 불일치 (구분 노출 없음) |
| `ACCOUNT_DELETED` | 401 | 탈퇴 계정 |
| `ACCOUNT_SUSPENDED` | 401 | 정지 계정 |
| `ACCOUNT_WITHDRAWN` | 200 | 회원 탈퇴 완료 |
| `EMAIL_ALREADY_EXISTS` | 409 | 이메일 중복 |
| `PHONE_ALREADY_EXISTS` | 409 | 휴대전화 중복 |
| `INVITE_INVALID` | 400 | 초대 토큰 무효·이미 사용 |
| `INVITE_EXPIRED` | 400 | 초대 만료 |
| `SIGNUP_OK` | 201 | 회원가입 |
| `LOGIN_OK` | 200 | 로그인 |
| `LOGOUT_OK` | 200 | 로그아웃 |
| `REFRESH_OK` | 200 | 토큰 재발급 |
| `ME_OK` | 200 | 현재 사용자 |
| `ADMIN_INVITE_CREATED` | 201 | admin 초대 발송 |
| `ADMIN_INVITE_ACCEPTED` | 201 | 초대로 admin 가입 |
| `DESIGNER_NOT_FOUND` | 404 | 디자이너 없음/삭제됨. 고객 공개 조회(상세·시술·영업시간·예외일)에서는 `INACTIVE`·정지·탈퇴도 같은 코드 ([OD-15](./OPEN-DECISIONS.md)) |
| `WEEKLY_SCHEDULES_OK` | 200 | 주간 영업시간 조회 |
| `SCHEDULE_EXCEPTIONS_OK` | 200 | 스케줄 예외 조회 |
| `AVAILABLE_TIMES_OK` | 200 | 하루 예약 가능 시간 조회 |
| `NOTIFICATION_LIST_OK` | 200 | 내 알림 목록 |
| `NOTIFICATION_READ_OK` | 200 | 알림 읽음 |
| `NOTIFICATION_READ_ALL_OK` | 200 | 전체 읽음 |
| `NOTIFICATION_BROADCAST_OK` | 201 | GENERAL 공지 발송 |
| `NOTIFICATION_NOT_FOUND` | 404 | 알림 없음(또는 내 수신 아님) |
| `NOTIFICATION_AUDIENCE_EMPTY` | 400 | 공지 대상 사용자 없음 |
| `INTERNAL_ERROR` | 500 | 처리되지 않은 서버 오류 |

필드별 validation `errors[]` 형태는 later.

---

## 1. Auth / Account

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| POST | `/auth/signup` | body `role: CLIENT\|DESIGNER` + 역할별 필드. ADMIN 거부 | Public |
| POST | `/auth/login` | 로그인 → Cookie. deleted/suspended 거부 | Public |
| POST | `/auth/logout` | RefreshSession revoke + 쿠키 삭제 | AUTH |
| POST | `/auth/refresh` | refresh 로테이션 + access 재발급 (refresh cookie). 로테이션 직후 10초는 이전 refresh도 허용 ([OD-12](./OPEN-DECISIONS.md)) | Public (refresh cookie) |
| GET | `/auth/me` | 현재 사용자 (password 제외) | AUTH |
| POST | `/auth/admin/invites` | admin 초대 (Resend, 미설정 시 로그) | ADMIN |
| POST | `/auth/admin/invites/accept` | body: token, email, password, passwordConfirm, name | Public |
| PATCH | `/account/me` | 프로필 수정 | AUTH |
| POST | `/account/withdraw` | 탈퇴 (`email`·`phoneNumber`·`name`·`nickname` 익명화, `description` 삭제 + deletedAt. DESIGNER는 Designer 프로필(`nickname`·`description`·`workplaceName`·`address`)도 익명화 — [REQUIREMENTS.md](./REQUIREMENTS.md) 탈퇴). 같은 트랜잭션에서 시작 전 `RESERVED` 일괄 취소 + 슬롯 해제 + 상대방 알림 — [OD-15](./OPEN-DECISIONS.md) | AUTH |

> 현재 사용자 조회는 **`GET /auth/me`만**. Cookie·TTL: [OD-12](./OPEN-DECISIONS.md).

---

## 2. Designer

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| GET | `/designers` | 리스트 (cursor 페이지네이션, 닉네임 검색·지역 필터, `totalCount`/`minPrice`). `ACTIVE`이고 정지·탈퇴가 아닌 디자이너만 ([OD-15](./OPEN-DECISIONS.md)) | Public |
| GET | `/designers/:id` | 상세 (`cancelPolicy` / `cancelBeforeDays` / `cancelNotice` 포함) | Public |
| POST | `/designers` | 프로필 등록 (본인 User ↔ Designer, 지역 optional) | DESIGNER |
| PATCH | `/designers/:id` | 부분 수정 (닉네임·지역·CancelPolicy) | DESIGNER(본인), ADMIN |
| GET | `/designers/me` | 본인 프로필. 공개 조회와 달리 `INACTIVE`여도 200. 프로필 없음·삭제 → `404 DESIGNER_NOT_FOUND` ([OD-15](./OPEN-DECISIONS.md)) | DESIGNER |
| PATCH | `/designers/:id/status` | 활동 상태 전환. `INACTIVE`로 바꾸면 같은 트랜잭션에서 시작 전 `RESERVED` 일괄 취소 + 슬롯 해제 + 이력(사유: 활동 중지), 커밋 후 고객에게 `CANCELED` 알림. `ACTIVE`로 되돌려도 취소된 예약은 복구하지 않음 ([OD-15](./OPEN-DECISIONS.md)) | DESIGNER(본인) |

#### `PATCH /designers/:id/status`

```json
// body
{ "status": "INACTIVE" }   // "ACTIVE" | "INACTIVE"

// 200 data
{
  "designer": { "id": "1", "status": "INACTIVE", "...": "GET /designers/:id와 같은 필드" },
  "canceledReservationCount": 3
}
```

- 취소 전 "예약 N건이 취소됩니다" 안내는 FE가 `GET /designers/:id/reservations`에서 시작 전 `RESERVED` 건수로 보여 준다. 실제 취소 건수는 응답의 `canceledReservationCount`.
- 이미 같은 상태여도 200 (`canceledReservationCount: 0`).
- 동시성: 디자이너 행 `FOR UPDATE`. 예약 생성·일정 변경은 트랜잭션 안에서 디자이너 행 `FOR SHARE` 후 상태를 다시 확인한다 (전환 중 새 예약이 취소 대상에서 빠지지 않게). 이 잠금 대기는 최대 3초(`lock_timeout`)이고, 넘으면 `409 RESERVATION_TIME_CONFLICT`로 다시 시도를 안내한다 (전환이 오래 걸려도 500이 나지 않게).

#### `GET /designers` query

| 파라미터 | 필수 | 설명 |
| --- | --- | --- |
| `limit` | O | 페이지 크기 |
| `cursor` | | 다음 페이지 커서 |
| `q` | | 닉네임 부분 일치 (case-insensitive) |
| `regionSido` | | 시/도 exact match (예: `서울특별시`). 코드 allowlist |
| `regionSigungu` | | 시/군/구 exact match. **`regionSido`와 함께** |

#### `GET /designers` 응답 (목록)

envelope에 `data` / `nextCursor` / `totalCount` (필터 적용 전체 건수).  
`data[]` 항목은 Designer 공개 필드 + `minPrice` (`Service.price` 중 soft-delete 제외 최저가. 시술 없으면 `null`).

#### `GET /designers/:id` 응답 (취소 정책)

Designer 공개 필드에 포함.

| 필드 | 설명 |
| --- | --- |
| `cancelPolicy` | `ALWAYS` \| `BEFORE_DAYS` \| `NO_REFUND` \| `MANUAL` |
| `cancelBeforeDays` | `BEFORE_DAYS`일 때 N. 그 외 `null` |
| `cancelNotice` | 안내 문구. 없으면 `null` |

#### `POST /designers` body

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `nickname` | O | |
| `regionSido` | | 시/도. `regionSigungu`와 **함께** |
| `regionSigungu` | | 시/군/구 |

#### `PATCH /designers/:id` body

부분 수정. 아래 중 하나 이상.

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `nickname` | | 닉네임 |
| `regionSido` | | 시/도. `regionSigungu`와 **함께** 보내거나, 둘 다 `null`(지역 해제) |
| `regionSigungu` | | 시/군/구 |
| `cancelPolicy` | | 취소 정책 |
| `cancelBeforeDays` | | 1~14 정수 ([OD-14](./OPEN-DECISIONS.md)). `BEFORE_DAYS`로 바꿀 때 필수(현재 값이 없을 때). 다른 정책이면 `null`로 저장 |
| `cancelNotice` | | 안내 문구. `null`이면 삭제 |

`cancelPolicy`·`cancelBeforeDays`는 둘 중 하나라도 보내면 함께 저장된다(정책·기한 조합이 항상 일관). `cancelNotice`만 보내면 정책·기한은 바뀌지 않는다.

지역 표기는 공식 행정구역명. 카카오맵 연동 없음(FE 셀렉트 → BE 저장). 허용 값: `be/src/lib/regions.ts`.
| DELETE | `/designers/:id` | soft delete. 같은 트랜잭션에서 시작 전 `RESERVED` 일괄 취소 + 슬롯 해제 + 고객 알림 — [OD-15](./OPEN-DECISIONS.md) | DESIGNER(본인), ADMIN |
| GET | `/designers/:id/services` | 시술 리스트 | Public |
| POST | `/designers/:id/services` | 시술 등록 | DESIGNER(본인) |
| PATCH | `/services/:id` | 시술 수정 | DESIGNER |
| DELETE | `/services/:id` | 시술 soft delete | DESIGNER |
| GET | `/designers/:id/weekly-schedules` | 주간 영업시간 (`weekday` 0=일…6=토, `startTime`/`endTime`=`HH:mm`) | Public |
| PUT | `/designers/:id/weekly-schedules` | 주간 영업 (Slot 58일 동기화, 단일 트랜잭션) | DESIGNER |
| GET | `/designers/:id/schedule-exceptions` | 휴무·예외일 (`date`=`YYYY-MM-DD`, 시각=`HH:mm`) | Public |
| PUT | `/designers/:id/schedule-exceptions` | 특정일 휴무/커스텀 (같은 date upsert, Slot 동기화) | DESIGNER |
| GET | `/designers/:id/available-times` | 하루(KST) 예약 가능 시작 시각. query `date`, `serviceId` (아래) | Public |
| POST | `/designers/:id/calendar-blocks` | 구간 차단 (`AVAILABLE → BLOCKED`) | DESIGNER(본인) |
| DELETE | `/designers/:id/calendar-blocks/:blockId` | 차단 해제 (`BLOCKED → AVAILABLE` 또는 영업시간 밖이면 Slot 삭제) | DESIGNER(본인) |
| GET | `/designers/:id/stats` | 월별 예약 건수 등 | DESIGNER(본인), ADMIN |

#### `GET /designers/:id/schedule-exceptions` query

| 파라미터 | 필수 | 설명 |
| --- | --- | --- |
| `from` | | 시작일 `YYYY-MM-DD` (포함). 생략 시 **오늘(KST)** |
| `to` | | 종료일 `YYYY-MM-DD` (포함). 생략 시 `from`+`SLOT_HORIZON_DAYS`(58) |

달력에 없는 날짜(예: `2026-02-31`), 최종 `from > to`(예: `to`만 과거로 보냄), 기간이 **366일 초과**면 `400 VALIDATION_FAILED`.  
응답 항목의 `memo`는 **고객에게 공개되는 안내 문구**다 ([OD-14](./OPEN-DECISIONS.md)).

#### `GET /designers/:id/available-times`

고객 예약 화면의 시간 선택용. **하루 단위**로 조회한다.

| 파라미터 | 필수 | 설명 |
| --- | --- | --- |
| `date` | O | 날짜 `YYYY-MM-DD` (KST) |
| `serviceId` | O | 시술 id. 시술 시간(`durationMinutes`)만큼 연속된 구간으로 판단 |

```json
// 200 data
{
  "date": "2026-12-21",
  "serviceId": "3",
  "durationMinutes": 60,
  "times": [
    { "time": "10:00", "startAt": "2026-12-21T01:00:00.000Z", "endAt": "2026-12-21T02:00:00.000Z", "available": true },
    { "time": "10:30", "startAt": "2026-12-21T01:30:00.000Z", "endAt": "2026-12-21T02:30:00.000Z", "available": false }
  ]
}
```

- `times`: 영업시간(예외일 반영) 안에 시술 구간 **전체**가 들어가는 30분 단위 시작 시각 전부. 휴무일이면 빈 배열. `time`은 KST `HH:mm`, `startAt`/`endAt`은 ISO(UTC).
- `available`: `POST /reservations`와 같은 규칙으로 지금 예약할 수 있는지 — 시작 30분 전 마감 전, CalendarBlock과 겹치지 않음, 구간 Slot이 모두 `AVAILABLE`. `false`인 시각은 화면에서 선택 불가로 표시한다.
- 조회 시점 상태일 뿐이다. 실제 점유는 `POST /reservations`에서 다시 검증한다 (그사이 다른 예약이 잡히면 `409 RESERVATION_TIME_CONFLICT`).
- 실패: 활동 중지·정지·탈퇴·없는 디자이너 `404 DESIGNER_NOT_FOUND` ([OD-15](./OPEN-DECISIONS.md)) · 없음·삭제·다른 디자이너의 시술 `404 SERVICE_NOT_FOUND` · 예약 가능 범위(D+0~D+55) 밖 날짜 `400 RESERVATION_OUT_OF_RANGE` · `date`/`serviceId` 누락·형식 오류·달력에 없는 날짜 `400 VALIDATION_FAILED`.

스케줄·CalendarBlock 쓰기 규칙: [OD-10](./OPEN-DECISIONS.md), Slot 동기화: [OD-11](./OPEN-DECISIONS.md) / [ARCHITECTURE.md](./ARCHITECTURE.md) §6.7.

#### 스케줄·CalendarBlock 쓰기 실패 code (초안)

| code | HTTP | 설명 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | Zod·형식. CalendarBlock `startAt`/`endAt`이 30분 격자가 아님 |
| `CALENDAR_BLOCK_CONFLICT` | 409 | 동일 디자이너 블록 구간 겹침, 또는 대상 Slot이 `RESERVED`/`BLOCKED`라 차단 등록 불가(부분 차단 없음) |
| `RESERVATION_TIME_CONFLICT` | 409 | 스케줄 축소·Slot 삭제와 고객 예약이 같은 칸을 두고 경쟁해 조건부 갱신/삭제가 실패한 경우(예약 생성과 동일 code 재사용 가능) |

---

## 3. Reservation

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| POST | `/reservations` | 예약 생성 → **RESERVED** (자동 확정). 결제 도입 후 PENDING 가능 | CLIENT |
| PATCH | `/reservations/:id` | 스케줄 수정(재점유). body: `startAt`. `endAt`은 시술 duration으로 산출. `RESERVED`만. 활동 중지·정지·탈퇴 디자이너면 `404 DESIGNER_NOT_AVAILABLE` | CLIENT(본인) |
| POST | `/reservations/:id/cancel` | 고객 취소. CancelPolicy 스키마·검증은 later(현재 RESERVED면 즉시 취소) | CLIENT(본인) |
| POST | `/reservations/:id/designer-cancel` | 디자이너 취소 (정책 무관) | DESIGNER |
| POST | `/reservations/:id/cancel-requests/:requestId/resolve` | `MANUAL` 요청 처리·환불 선택 (later/스키마 시) | DESIGNER |
| PATCH | `/reservations/:id/status` | COMPLETED / NO_SHOW | DESIGNER |
| GET | `/reservations/me` | 내 예약 | CLIENT |
| GET | `/designers/:id/reservations` | 디자이너 예약 목록 | DESIGNER(본인) |
| GET | `/reservations/:id` | 상세 | CLIENT(본인) / DESIGNER / ADMIN |
| GET | `/reservations/:id/history` | 상태 이력 | 관련자 |

**폐기:** `POST .../approve`, `POST .../reject` (승인형 확정 없음 → [OD-3](./OPEN-DECISIONS.md)).

서버 검증: 30분 단위, 시작 30분 전, 예약 가능 범위(D+0~D+55), 영업시간, Slot 점유. CancelPolicy는 later. ([ARCHITECTURE.md](./ARCHITECTURE.md) §6·§6.7)

#### `POST /reservations` 실패 code

검증 규칙 SSOT: [ARCHITECTURE.md](./ARCHITECTURE.md) §6.  
Zod/형식은 `VALIDATION_FAILED`. **과거·30분 마감은** `RESERVATION_TOO_LATE`로 **분리**.  
CancelPolicy 검증은 later.

| code | HTTP | 설명 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | Zod·형식 (30분 단위 시작 시각, duration 30분 배수 등) |
| `RESERVATION_TOO_LATE` | 400 | 과거 `startAt` 또는 시작 30분 전 마감 위반 (딱 30분 전은 허용) |
| `RESERVATION_OUT_OF_RANGE` | 400 | 예약 가능 범위(D+0~D+55) 밖 |
| `DESIGNER_NOT_AVAILABLE` | 404 | 디자이너 없음·삭제·`INACTIVE`·정지(User `suspendedAt`)·탈퇴 등 예약 불가 ([OD-15](./OPEN-DECISIONS.md)). **의도적으로 통합** — 고객 API에서 존재 여부/비활성을 구분하지 않음 (노출 최소화·FE 단순화). 어드민·본인 API에서 세분이 필요하면 그때 분리 검토 |
| `SERVICE_NOT_FOUND` | 404 | 시술 없음·삭제 |
| `SERVICE_DESIGNER_MISMATCH` | 400 | 시술이 해당 디자이너 소유가 아님 |
| `OUTSIDE_BUSINESS_HOURS` | 400 | 영업시간·예외·CalendarBlock 밖 |
| `RESERVATION_TIME_CONFLICT` | 409 | 동일 구간 Slot 점유 실패 (낙관적 락 version/status 불일치). 또는 디자이너 활동 상태 전환이 진행 중이라 디자이너 행 잠금을 3초 안에 얻지 못함 (일정 변경도 같음). 자동 재시도 없음 → [OD-11](./OPEN-DECISIONS.md) |

성공 code(초안): `RESERVATION_CREATED` (201).

#### 예약 응답 (`data`)

생성·상세·내 예약·디자이너 예약 목록·취소·상태 변경·일정 변경 응답이 같은 형태다. 목록은 이 객체의 배열.

```json
{
  "id": "12",
  "userId": "uuid",
  "designerId": "3",
  "serviceId": "5",
  "startAt": "2026-12-21T02:00:00.000Z",
  "endAt": "2026-12-21T03:00:00.000Z",
  "reservationStatus": "RESERVED",
  "requestMessage": "앞머리는 짧게 잘라주세요.",
  "priceSnapshot": 60000,
  "createdAt": "…", "updatedAt": "…", "deletedAt": null,
  "service": { "id": "5", "name": "레이어드컷", "price": 60000, "durationMinutes": 60 },
  "designer": {
    "id": "3", "userId": "uuid", "nickname": "김소연", "status": "ACTIVE",
    "workplaceName": "어반헤어 스튜디오", "regionSido": "서울특별시", "regionSigungu": "강남구", "address": "테헤란로 1"
  },
  "client": { "name": "박지후" }
}
```

- `designer.workplaceName`/`regionSido`/`regionSigungu`/`address`: 예약 카드·완료 화면의 매장 표시용. 미입력이면 `null`.
- `client.name`: 디자이너 예약 관리 화면의 고객 표시용 (`User.name`). 연락처·이메일은 담지 않는다.
- `requestMessage`: 최대 1000자. 취소 정책(`cancelPolicy` 등)은 담지 않는다 (고객 취소 정책 검증은 later).

| 성공 code | HTTP | 설명 |
| --- | --- | --- |
| `RESERVATION_CREATED` | 201 | 예약 생성 |
| `RESERVATION_GET_OK` | 200 | 예약 상세 |
| `RESERVATION_LIST_OK` | 200 | 내 예약 (`startAt` 내림차순) |
| `DESIGNER_RESERVATION_LIST_OK` | 200 | 디자이너 예약 목록 (`startAt` 오름차순) |
| `RESERVATION_CANCELED` | 200 | 고객·디자이너 취소 |
| `RESERVATION_STATUS_UPDATED` | 200 | 완료·노쇼 (상호 변경은 예약 당일까지) |
| `RESERVATION_UPDATED` | 200 | 일정 변경 |

실패 공통: 없는 예약 `404 RESERVATION_NOT_FOUND`, 본인/담당 아님 `403 FORBIDDEN`, 변경 불가 상태 `400 VALIDATION_FAILED`, 동시 변경·슬롯 해제 충돌 `409 RESERVATION_TIME_CONFLICT`.

---

## 4. Review

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| POST | `/reservations/:id/reviews` | 작성 (COMPLETED, 1회) | CLIENT(본인) |
| PATCH | `/reviews/:id` | 수정 | CLIENT(본인) |
| DELETE | `/reviews/:id` | soft delete | CLIENT(본인) |
| GET | `/designers/:id/reviews` | 디자이너 리뷰 목록 | Public / DESIGNER |

---

## 5. Notification

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| GET | `/notifications` | 내 알림 | AUTH |
| PATCH | `/notifications/:id/read` | 읽음 (`:id` = notification id) | AUTH |
| POST | `/notifications/read-all` | 전체 읽음 | AUTH |
| POST | `/admin/notifications/broadcast` | GENERAL 공지 | ADMIN |

- `GET /notifications` query: `limit`(필수, 1–100), `cursor`(optional), `status=READ\|UNREAD`(optional).  
  응답: `data[]`, `nextCursor`, `unreadCount`.  
  item: `id`, `recipientId`, `notificationType`, `content`, `reservationId`, `status`, `createdAt`.
- `POST /admin/notifications/broadcast` body: `{ content, audience: CLIENT\|DESIGNER\|ALL }`.  
  탈퇴(`deletedAt`) 제외. 수신자는 청크 `createMany`(동기, 큐 later).

---

## 6. Admin

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| GET | `/admin/users` | CLIENT/DESIGNER 리스트. 정지 회원도 포함 (정지 여부 표시). 탈퇴 회원은 기본 제외. `?status=withdrawn`이면 탈퇴 회원만 (익명화된 값). `status`에 그 밖의 값은 `400 VALIDATION_FAILED` — [OD-15](./OPEN-DECISIONS.md) | ADMIN |
| POST | `/admin/users/:id/suspend` | 정지. 같은 트랜잭션에서 시작 전 `RESERVED` 일괄 취소 + 슬롯 해제 + 이력(`changedById`=ADMIN). 알림: DESIGNER 정지 → 고객, CLIENT 정지 → 디자이너 — [OD-1](./OPEN-DECISIONS.md) | ADMIN |
| POST | `/admin/users/:id/unsuspend` | 해제 | ADMIN |

---

## 7. 확장 후보 (스키마 변경 시)

| 항목 | 비고 |
| --- | --- |
| Designer CancelPolicy 필드 | **스키마 반영** (`cancelPolicy` / `cancelBeforeDays` / `cancelNotice`). GET/PATCH 구현. 고객 취소 검증·환불·MANUAL resolve는 later [OD-4](./OPEN-DECISIONS.md) |
| Slot + version | **확정** — [OD-11](./OPEN-DECISIONS.md). 스키마 반영 |
| Payment / HELD 플로우 | later |
| Store / OWNER | 제품 비범위 — 도입 안 함 ([OD-2](./OPEN-DECISIONS.md)) |

---

## 8. 미완

- 요청·응답 DTO 상세
- 필드별 validation `errors[]`
- 페이지네이션 포맷
- OpenAPI(Swagger) 여부

# Database

소스 오브 트루스: `prisma/schema.prisma`  
이 문서는 **현재 DB 모델** 설명이다. 요구사항 갭은 [§6](#6-요구사항-대비-갭).

---

## 1. 엔티티 관계

```
User (CLIENT | DESIGNER | ADMIN)
 ├── Designer? (1:1, role=DESIGNER)
 │     ├── Service[]
 │     ├── WeeklySchedule[]      @@unique(designerId, weekday)
 │     ├── ScheduleException[]   @@unique(designerId, date)
 │     ├── CalendarBlock[]
 │     ├── Slot[]                @@unique(designerId, startAt)
 │     └── Reservation[]
 │
 ├── RefreshSession[]
 ├── AdminInvite[] (invitedBy, role=ADMIN이 발송)
 ├── Reservation[] (client로서)
 │     ├── Slot[] (점유 N개)
 │     ├── ReservationStatusHistory[]
 │     ├── Notification[]
 │     └── Review? (1:1)
 │
 ├── NotificationRecipient[]
 └── ReservationStatusHistory[] (changedBy)
```

**Store 테이블 없음.** 사업 단위는 `Designer` (`workplaceName`, `regionSido`/`regionSigungu`, `address`).  
예약: `User(CLIENT) → Reservation → Designer + Service`, 점유는 `Slot[]`.

---

## 2. 모델 상세

### User

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | Uuid | PK | |
| email | String | unique | |
| password | String | | |
| name | String | | |
| nickname | String | | 필수. 중복 허용(스키마 제약 없음). CLIENT/DESIGNER 가입 필수. ADMIN은 수락/시드 시 `name`으로 채움 |
| phoneNumber | String? | unique, nullable | CLIENT/DESIGNER 필수(앱). ADMIN은 null |
| description | String? | | |
| role | Role | | `CLIENT` \| `DESIGNER` \| `ADMIN` |
| createdAt / updatedAt | Timestamptz | | |
| deletedAt | Timestamptz? | | soft delete. 탈퇴 시 개인정보 필드 익명화 ([REQUIREMENTS.md](./REQUIREMENTS.md) 탈퇴) |
| suspendedAt | Timestamptz? | | 정지 |
| suspendedReason | String? | | |

### RefreshSession

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | Uuid | PK | |
| userId | Uuid | → User | |
| tokenHash | String | unique | refresh JWT의 SHA-256 |
| expiresAt | Timestamptz | | |
| revokedAt | Timestamptz? | | 로그아웃·로테이션·탈퇴 |
| replacedById | Uuid? | | 로테이션으로 폐기될 때 이어받은 새 세션 id. 로그아웃·전체 폐기는 null. 동시 갱신 유예 판단 ([OD-12](./OPEN-DECISIONS.md)) |
| createdAt | Timestamptz | | |

### AdminInvite

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | Uuid | PK | |
| email | String | | 초대 대상 |
| tokenHash | String | unique | 초대 토큰 SHA-256 |
| invitedById | Uuid | → User | 초대한 ADMIN |
| expiresAt | Timestamptz | | 발급 + 7일 |
| acceptedAt | Timestamptz? | | 수락 시각 |
| createdAt | Timestamptz | | |

동일 email 미수락 초대는 재초대 시 덮어쓰기 ([OD-12](./OPEN-DECISIONS.md)).

### Designer

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | BigInt | PK, autoincrement | |
| userId | Uuid | unique → User | 1:1 |
| nickname | String | | |
| description | String? | | |
| workplaceName | String? | | 근무지/가게명 |
| regionSido | String? | | 시/도 (예: `서울특별시`). Prisma enum 없음. 허용 값은 코드 allowlist (`src/lib/regions.ts`) |
| regionSigungu | String? | | 시/군/구 (예: `강남구`). `regionSido`와 쌍. 인덱스 `(regionSido, regionSigungu)` |
| address | String? | | 상세 주소 (표시용) |
| status | DesignerStatus | default ACTIVE | `ACTIVE` \| `INACTIVE`. `INACTIVE` = 디자이너 본인이 켜는 활동 중지(예약 받지 않음). 관리자 조치는 User 정지 — [OD-15](./OPEN-DECISIONS.md) |
| cancelPolicy | CancelPolicy | default ALWAYS | `ALWAYS` \| `BEFORE_DAYS` \| `NO_REFUND` \| `MANUAL` — [REQUIREMENTS.md](./REQUIREMENTS.md) §8, [OD-4](./OPEN-DECISIONS.md) |
| cancelBeforeDays | Int? | | `BEFORE_DAYS`일 때 시작 N일 전 기준. 그 외 null |
| cancelNotice | String? | | 취소 안내 문구 (특히 `MANUAL`) |
| createdAt / updatedAt | Timestamptz | | |
| deletedAt | Timestamptz? | | |

환불 금액·`MANUAL` 취소 요청 resolve 스키마는 **later** (결제 도입 시).

### Service

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| id | BigInt PK | |
| designerId | → Designer | |
| name, price, durationMinutes | | 시술 소요(분) |
| deletedAt | | soft delete |

제약: `@@unique([id, designerId])` — `Reservation`의 복합 FK `(serviceId, designerId) → Service(id, designerId)` 대상.

### WeeklySchedule

요일별 기본 영업. `@@unique([designerId, weekday])`. `startTime` / `endTime` = `Time(0)`.

**왜 디자이너당 한 행(JSON 등)이 아니라 요일별 행인가**

- 요일마다 시작·끝이 다를 수 있고, 월~일이면 **최대 7행**(요일당 1구간). UI/API에서 주간을 한 덩어리로 보여줘도 **저장은 요일 단위**로 둔다.
- 한 행에 주간 전체를 JSON으로 몰아넣으면 저장은 단순해지지만, 특정 요일만 수정·DB 제약(`unique`)·인덱스·Slot 생성이 앱 코드에 더 많이 의존한다.
- `ScheduleException`이 **특정 날짜만** `WeeklySchedule`을 덮어쓰는 모델([ARCHITECTURE.md](./ARCHITECTURE.md) §6.4)과도, “그 요일의 start/end 한 줄”을 읽는 쪽이 맞다.
- Slot 동기화 시 날짜→요일→해당 `WeeklySchedule` 조회가 단순해진다.

### ScheduleException

특정일 휴무/커스텀. `type`: `CLOSED` \| `CUSTOM_HOURS`. `@@unique([designerId, date])`.  
**규칙:** 해당 날짜에 예외가 있으면 `WeeklySchedule`을 **덮어씀**. `CLOSED`=종일 불가, `CUSTOM_HOURS`=그날 예외 구간만 영업. → [ARCHITECTURE.md](./ARCHITECTURE.md) §6.4  
`memo`는 **고객에게 공개되는 안내 문구**(공개 GET 응답·매장 탭 노출). 개인 메모 용도 아님 → [OD-14](./OPEN-DECISIONS.md)

### CalendarBlock

구간 차단. `type`: `EXTERNAL_BOOKING` \| `TIME_OFF` \| `ETC`. `startAt` / `endAt` (30분 격자, 앱에서 밀리초 맞춤).  
**규칙:** 그날 영업 가능 시간 **안에서 추가 차단**(예약 생성 검증). 쓰기: 동일 디자이너 블록 겹침 **거절**(동시 등록은 디자이너 행 `FOR UPDATE`). 영업시간 밖 등록은 행만 저장 후 Slot 생성 시 `BLOCKED`로 반영하되, **기존 예약과 구간이 겹치면 거절**. → [OD-10](./OPEN-DECISIONS.md)·[OD-11](./OPEN-DECISIONS.md).

### Slot

디자이너별 **30분** 점유 단위. 동시성·운영 SSOT: [OD-11](./OPEN-DECISIONS.md).

| 컬럼 | 설명 |
| --- | --- |
| designerId | → Designer |
| startAt / endAt | 슬롯 구간 (`[startAt, endAt)`, 정확히 30분) |
| status | `AVAILABLE` \| `HELD` \| `RESERVED` \| `BLOCKED` |
| version | 낙관적 락. 점유·해제·차단·삭제 경쟁 시 `version++` / 조건부 갱신 |
| heldUntil | 결제 later용 홀드 만료. 결제 전에는 null |
| reservationId | 점유 중이면 → Reservation (nullable) |
| calendarBlockId | `BLOCKED`일 때 → CalendarBlock (nullable). `reservationId`와 대칭. `ON DELETE SET NULL` |
| createdAt / updatedAt | |

제약: `@@unique([designerId, startAt])` + 30분 격자 DB `CHECK` 제약(`slot_30min_grid_check`: `00/30분`, `0초`, `endAt = startAt + 30m`, raw migration 적용됨. **밀리초 CHECK 보강 안 함** — 앱에서 맞춤 → [OD-11](./OPEN-DECISIONS.md)).  
인덱스: `(designerId, startAt)` 유니크 인덱스로 조회·차단·취소 기간 조회를 처리. `reservationId` / `calendarBlockId` 등 추가 인덱스는 병목 확인 전까지 두지 않음.  
상태 의미: `AVAILABLE` = 영업시간 안·차단 없음. `BLOCKED` = CalendarBlock 전용(`calendarBlockId`로 연결; 영업시간 축소용 별도 상태 없음 — 축소 시 `AVAILABLE`은 **삭제**). `RESERVED` = 취소·거절되지 않은 예약 연결(`COMPLETED`/`NO_SHOW` 포함 유지).

### Reservation

| 컬럼 | 설명 |
| --- | --- |
| userId, designerId, serviceId | FK (`(serviceId, designerId) → Service(id, designerId)` 복합 FK 포함) |
| startAt / endAt | 예약 구간 |
| reservationStatus | enum |
| requestMessage, priceSnapshot | optional |
| deletedAt | soft delete |
| slots | 점유한 Slot[] |

**없음:** storeId, Payment (CancelPolicy는 Designer에 반영)

### ReservationStatusHistory

`fromStatus`(최초 null), `toStatus`, `changedById`, `reason`, `createdAt`.

### Notification / NotificationRecipient

알림 1건 + 수신자 N. `notificationStatus`: `UNREAD` \| `READ`.

### Review

`reservationId` **unique** (예약당 1개). rating, content, soft delete.

### JobWatermark

배치 잡 처리 구간 워터마크. `jobName` PK, `watermark`는 처리 완료한 조회 구간의 exclusive end(UTC). 예: 예약 리마인더는 `startAt` 커버 상한.

---

## 3. Enum

```
Role:                   CLIENT | DESIGNER | ADMIN
DesignerStatus:         ACTIVE | INACTIVE
ScheduleExceptionType:  CLOSED | CUSTOM_HOURS
CalendarBlockType:      EXTERNAL_BOOKING | TIME_OFF | ETC
SlotStatus:             AVAILABLE | HELD | RESERVED | BLOCKED
ReservationStatus:      PENDING | RESERVED | REJECTED | COMPLETED | NO_SHOW | CANCELED
NotificationType:       GENERAL | RESERVATION_REQUESTED | RESERVED | REJECTED
                        | UPDATED | CANCELED | REMINDER | REVIEW_REQUEST | REVIEW_CREATED
NotificationStatus:     READ | UNREAD
```

### 예약 상태 전이 (제품 규칙)

```
→ RESERVED → COMPLETED
           → NO_SHOW
           → CANCELED
(결제 후) PENDING → RESERVED | CANCELED
```

- **자동 확정:** 검증 통과(또는 결제 성공) → `RESERVED`. 승인 플로우 없음.
- 스키마의 `REJECTED` / `RESERVATION_REQUESTED`는 **폐기·미사용** 예정 ([OD-3](./OPEN-DECISIONS.md)).

---

## 4. 관계 요약

| From | To | 카디널리티 |
| --- | --- | --- |
| User | Designer | 0..1 |
| Designer | Service / WeeklySchedule / ScheduleException / CalendarBlock / Slot / Reservation | 1:N |
| User | Reservation | 1:N (client) |
| Service | Reservation | 1:N |
| Reservation | Slot | 1:N (시술 길이에 따라 N) |
| CalendarBlock | Slot | 1:N (`calendarBlockId`, `BLOCKED` 칸) |
| Reservation | Review | 0..1 |
| Reservation | ReservationStatusHistory / Notification | 1:N |
| Notification | NotificationRecipient | 1:N |

---

## 5. 도메인 매핑

| 영역 | 현재 표현 |
| --- | --- |
| 사업자 | `Role.DESIGNER` + Designer |
| 근무지 표시 | `workplaceName`, `regionSido`/`regionSigungu`, `address` |
| 목록 탐색 | `GET /designers`: `q`(닉네임), 지역 필터, `totalCount`, 항목 `minPrice`(시술 최저가) |
| 영업/휴무 | WeeklySchedule, ScheduleException, CalendarBlock |
| 예약 | Reservation (구간 + status) + Slot[] (30분·version) |
| 리뷰 | Review 1:1 Reservation |
| 정지/탈퇴 | `suspendedAt` / `deletedAt` |

---

## 6. 요구사항 대비 갭

[REQUIREMENTS.md](./REQUIREMENTS.md) 대비 스키마에 없는 것:

| 요구 | 현재 |
| --- | --- |
| Designer `CancelPolicy` (+ beforeDays, 안내 문구) | **반영됨** (`cancelPolicy` / `cancelBeforeDays` / `cancelNotice`). 환불·MANUAL resolve는 later |
| Payment / 예약금 | `priceSnapshot`만. Slot에 `HELD`/`heldUntil` 스키마만 준비, 결제 로직 later |
| `REJECTED` 제거 | enum에 잔존 (미사용 예정) |

**제품 비범위:** Role `OWNER`, Store 다중 ([OD-2](./OPEN-DECISIONS.md)). later 전환 계획 없음.

**스키마가 DB SSOT.** 제품 규칙은 REQUIREMENTS / OD를 따른다.

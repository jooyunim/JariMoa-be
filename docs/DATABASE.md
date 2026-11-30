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
 │     └── Reservation[]
 │
 ├── Reservation[] (client로서)
 │     ├── ReservationStatusHistory[]
 │     ├── Notification[]
 │     └── Review? (1:1)
 │
 ├── NotificationRecipient[]
 └── ReservationStatusHistory[] (changedBy)
```

**Store 테이블 없음.** 사업 단위는 `Designer` (`workplaceName`, `address`).  
예약: `User(CLIENT) → Reservation → Designer + Service`.

---

## 2. 모델 상세

### User

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | Uuid | PK | |
| email | String | unique | |
| password | String | | |
| name | String | | |
| nickname | String? | | 중복 허용(스키마 제약 없음) |
| phoneNumber | String | unique | |
| description | String? | | |
| role | Role | | `CLIENT` \| `DESIGNER` \| `ADMIN` |
| createdAt / updatedAt | Timestamptz | | |
| deletedAt | Timestamptz? | | soft delete |
| suspendedAt | Timestamptz? | | 정지 |
| suspendedReason | String? | | |

### Designer

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | BigInt | PK, autoincrement | |
| userId | Uuid | unique → User | 1:1 |
| nickname | String | | |
| description | String? | | |
| workplaceName | String? | | 근무지/가게명 |
| address | String? | | |
| status | DesignerStatus | default ACTIVE | `ACTIVE` \| `INACTIVE` |
| createdAt / updatedAt | Timestamptz | | |
| deletedAt | Timestamptz? | | |

### Service

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| id | BigInt PK | |
| designerId | → Designer | |
| name, price, durationMinutes | | 시술 소요(분) |
| deletedAt | | soft delete |

### WeeklySchedule

요일별 기본 영업. `@@unique([designerId, weekday])`. `startTime` / `endTime` = `Time(0)`.

### ScheduleException

특정일 휴무/커스텀. `type`: `CLOSED` \| `CUSTOM_HOURS`. `@@unique([designerId, date])`.

### CalendarBlock

구간 차단. `type`: `EXTERNAL_BOOKING` \| `TIME_OFF` \| `ETC`. `startAt` / `endAt`.

### Reservation

| 컬럼 | 설명 |
| --- | --- |
| userId, designerId, serviceId | FK |
| startAt / endAt | 예약 구간 |
| reservationStatus | enum |
| requestMessage, priceSnapshot | optional |
| deletedAt | soft delete |

**없음:** Slot, version, heldUntil, storeId, Payment, cancelPolicy

### ReservationStatusHistory

`fromStatus`(최초 null), `toStatus`, `changedById`, `reason`, `createdAt`.

### Notification / NotificationRecipient

알림 1건 + 수신자 N. `notificationStatus`: `UNREAD` \| `READ`.

### Review

`reservationId` **unique** (예약당 1개). rating, content, soft delete.

---

## 3. Enum

```
Role:                   CLIENT | DESIGNER | ADMIN
DesignerStatus:         ACTIVE | INACTIVE
ScheduleExceptionType:  CLOSED | CUSTOM_HOURS
CalendarBlockType:      EXTERNAL_BOOKING | TIME_OFF | ETC
ReservationStatus:      PENDING | RESERVED | REJECTED | COMPLETED | NO_SHOW | CANCELED
NotificationType:       GENERAL | RESERVATION_REQUESTED | RESERVED | REJECTED
                        | CANCELED | REMINDER | REVIEW_REQUEST | REVIEW_CREATED
NotificationStatus:     READ | UNREAD
```

### 예약 상태 전이 (스키마)

```
PENDING → RESERVED → COMPLETED
                   → NO_SHOW
                   → CANCELED
PENDING → REJECTED
PENDING → CANCELED
RESERVED → CANCELED
```

`REJECTED` = 승인/거절형. 결제 확정 모델과의 정리는 [OPEN-DECISIONS.md](./OPEN-DECISIONS.md).

---

## 4. 관계 요약

| From | To | 카디널리티 |
| --- | --- | --- |
| User | Designer | 0..1 |
| Designer | Service / WeeklySchedule / ScheduleException / CalendarBlock / Reservation | 1:N |
| User | Reservation | 1:N (client) |
| Service | Reservation | 1:N |
| Reservation | Review | 0..1 |
| Reservation | ReservationStatusHistory / Notification | 1:N |
| Notification | NotificationRecipient | 1:N |

---

## 5. 도메인 매핑

| 영역 | 현재 표현 |
| --- | --- |
| 사업자 | `Role.DESIGNER` + Designer |
| 가게 | `workplaceName`, `address` |
| 영업/휴무 | WeeklySchedule, ScheduleException, CalendarBlock |
| 예약 | Reservation (구간 + status). Slot 없음 |
| 리뷰 | Review 1:1 Reservation |
| 정지/탈퇴 | `suspendedAt` / `deletedAt` |

---

## 6. 요구사항 대비 갭

[REQUIREMENTS.md](./REQUIREMENTS.md) 대비 스키마에 없는 것:

| 요구 | 현재 |
| --- | --- |
| Role `OWNER`, Store 다중 | `DESIGNER` 1프로필 |
| Slot + version + HELD | 없음 |
| CancelPolicy | 없음 |
| Payment / 예약금 | `priceSnapshot`만 |
| AdminInvite | 없음 |
| NotificationType `UPDATED` | 없음 |
| 결제 확정 = RESERVED | `REJECTED` 포함 승인형 |

갭 해소 여부는 미결. **스키마가 DB SSOT.**

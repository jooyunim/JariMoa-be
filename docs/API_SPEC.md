# API Spec (v1 초안)

권한: `Public` / `CLIENT` / `DESIGNER` / `ADMIN` / `AUTH`(로그인) — **목표 계약**  
베이스: Express. Cookie 인가는 later.  
대부분 **미구현**. 경로·권한 초안.

> **현재(데모):** 인증·role middleware 없음. API는 사실상 Public처럼 동작. 역할 화면은 FE에서 전환. [OD-8](./OPEN-DECISIONS.md)  
> 요구사항의 OWNER/Store API는 제품 방향. 현재 스키마는 Designer 중심이라 아래는 Designer 기준으로 적고, Store 경로는 확장 후보로 병기.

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

### code (현재 구현)

| code | HTTP | 설명 |
| --- | --- | --- |
| `DESIGNER_LIST_OK` | 200 | 디자이너 목록 |
| `DESIGNER_GET_OK` | 200 | 디자이너 상세 |
| `DESIGNER_CREATED` | 201 | 디자이너 등록 |
| `DESIGNER_UPDATED` | 200 | 디자이너 수정 |
| `DESIGNER_DELETED` | 200 | 디자이너 삭제 |
| `VALIDATION_FAILED` | 400 | Zod 등 입력 검증 실패 |
| `DESIGNER_NOT_FOUND` | 404 | 디자이너 없음/삭제됨 |
| `INTERNAL_ERROR` | 500 | 처리되지 않은 서버 오류 |

필드별 validation `errors[]` 형태는 later.

---

## 1. Auth / Account

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| POST | `/auth/signup` | 회원가입 (CLIENT/DESIGNER). ADMIN은 초대 토큰 | Public |
| POST | `/auth/login` | 로그인 → Cookie. deleted/suspended 거부 | Public |
| POST | `/auth/logout` | 쿠키 삭제 | AUTH |
| POST | `/auth/refresh` | access 재발급 | AUTH |
| GET | `/auth/me` | 현재 사용자 | AUTH |
| POST | `/auth/admin/invites` | admin 초대 (Resend) | ADMIN |
| POST | `/auth/admin/invites/accept` | 초대로 admin 가입 | Public |
| GET | `/account/me` | 프로필 (또는 `/auth/me` 통합) | AUTH |
| PATCH | `/account/me` | 프로필 수정 | AUTH |
| POST | `/account/withdraw` | 탈퇴 (익명화 + deletedAt) | AUTH |

---

## 2. Designer

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| GET | `/designers` | 리스트 (정렬, 페이지네이션) | Public |
| GET | `/designers/:id` | 상세 | Public |
| POST | `/designers` | 프로필 등록 (본인 User ↔ Designer) | DESIGNER |
| PATCH | `/designers/:id` | 수정 | DESIGNER(본인), ADMIN |
| DELETE | `/designers/:id` | soft delete | DESIGNER(본인), ADMIN |
| GET | `/designers/:id/services` | 시술 리스트 | Public |
| POST | `/designers/:id/services` | 시술 등록 | DESIGNER(본인) |
| PATCH | `/services/:id` | 시술 수정 | DESIGNER |
| DELETE | `/services/:id` | 시술 soft delete | DESIGNER |
| PUT | `/designers/:id/weekly-schedules` | 주간 영업 | DESIGNER |
| PUT | `/designers/:id/schedule-exceptions` | 특정일 휴무/커스텀 | DESIGNER |
| GET | `/designers/:id/stats` | 월별 예약 건수 등 | DESIGNER(본인), ADMIN |

---

## 3. Reservation

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| POST | `/reservations` | PENDING 생성 | CLIENT |
| POST | `/reservations/:id/approve` | 승인 → RESERVED | DESIGNER |
| POST | `/reservations/:id/reject` | 거절 → REJECTED | DESIGNER |
| POST | `/reservations/:id/cancel` | 고객 취소 | CLIENT(본인) |
| POST | `/reservations/:id/designer-cancel` | 디자이너 취소 | DESIGNER |
| PATCH | `/reservations/:id/status` | COMPLETED / NO_SHOW | DESIGNER |
| GET | `/reservations/me` | 내 예약 | CLIENT |
| GET | `/designers/:id/reservations` | 디자이너 예약 목록 | DESIGNER(본인) |
| GET | `/reservations/:id` | 상세 | CLIENT(본인) / DESIGNER / ADMIN |
| GET | `/reservations/:id/history` | 상태 이력 | 관련자 |

서버 검증: 30분 단위, 시작 30분 전, 영업시간, 시간 겹침.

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
| PATCH | `/notifications/:id/read` | 읽음 | AUTH |
| POST | `/notifications/read-all` | 전체 읽음 | AUTH |
| POST | `/admin/notifications/broadcast` | GENERAL 공지 | ADMIN |

---

## 6. Admin

| Method | Path | 설명 | 권한 |
| --- | --- | --- | --- |
| GET | `/admin/users` | CLIENT/DESIGNER 리스트 | ADMIN |
| POST | `/admin/users/:id/suspend` | 정지 | ADMIN |
| POST | `/admin/users/:id/unsuspend` | 해제 | ADMIN |

---

## 7. 확장 후보 (스키마 변경 시)

Store / Slot / Payment / CancelPolicy 도입 후:

- `/stores`, `/slots`, `/reservations/:id/pay` 등 — [REQUIREMENTS.md](./REQUIREMENTS.md)

---

## 8. 미완

- 요청·응답 DTO 상세
- 필드별 validation `errors[]`
- 페이지네이션 포맷
- OpenAPI(Swagger) 여부

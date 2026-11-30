# 미결 사항 (Open Decisions)

문서화 시 요구사항·구 설계·현재 스키마가 충돌한 부분.  
**권장안을 적어 두었으니 확정하면 REQUIREMENTS / DATABASE / API_SPEC에 반영.**

---

## OD-1. Admin 정지 시 진행 중 예약

| 옵션 | 내용 |
| --- | --- |
| A | 로그인 차단만. 기존 RESERVED는 유지 (owner/시스템이 별도 처리) |
| B | 정지와 동시에 해당 user의 PENDING/RESERVED 전부 CANCELED + 슬롯 해제 + 알림 |
| **권장** | **B (CLIENT)**. OWNER 정지는 가게 예약 정책 추가 논의 (위임 운영자 없음) |

상태: **미결**

---

## OD-2. Role 명칭: DESIGNER vs OWNER

| 현재 스키마 | 목표 요구사항 |
| --- | --- |
| `Role.DESIGNER` | `Role.OWNER` + 가게 소속 Designer 리소스 |

**권장:** OWNER로 통일. 미용사는 User role이 아님.

상태: 문서상 **OWNER로 확정**. 스키마 미반영.

---

## OD-3. 예약 확정 방식

| 구 설계 (ERD 메모) | 신규 규칙 |
| --- | --- |
| PENDING → 미용사 승인 → RESERVED / REJECTED | PENDING(홀드·결제) → 결제 성공 → RESERVED |

**권장·문서 확정:** 결제 성공 = 확정. `REJECTED` 제거.

상태: **확정 (결제 확정)**

---

## OD-4. 취소 정책 충돌

| 구 설계 | 신규 규칙 |
| --- | --- |
| 승인 후 고객 취소 = 시작 24h 전까지만 | 가게 `CancelPolicy` (ALWAYS / BEFORE_DAYS / NO_REFUND / MANUAL) |

**권장·문서 확정:** CancelPolicy.

상태: **확정 (CancelPolicy)**

---

## OD-5. Designer 로그인 계정 여부

미용사 개인 계정으로 앱에 로그인하는지, owner만 로그인하고 미용사는 데이터만인지.

| 옵션 | 내용 |
| --- | --- |
| A | v1: Designer = 리소스만 (로그인 없음) |
| B | Designer도 User 연결, 제한된 권한 |

**권장:** **A** (must 범위에 맞춤). 필요 시 later.

상태: **미결 (권장 A)**

---

## OD-6. 예약금 비율·금액 산정

시술가 대비 예약금 %인지, 가게/시술별 고정액인지.

상태: **미결** — Payment 도입 전 결정 필요.

---

## OD-7. API 경로 prefix

초안에 `/auth`, `/account`, `/stores` 혼용.  
기존 메모의 `/account/signup` vs `/auth/signup`.

**권장:** 인증은 `/auth/*`, 프로필·탈퇴는 `/account/*`.

상태: API_SPEC.md에 반영. 구현 전 최종 확정.

---

## OD-8. 데모용 인증 생략

포트폴리오/면접 데모에서 회원가입·로그인 장벽을 없애기 위함.

| 옵션 | 내용 |
| --- | --- |
| A | 현재: 인증·role middleware 없음. CLIENT/DESIGNER/ADMIN은 UI에서 전환해 확인 |
| B | HttpOnly Cookie + Express auth/role middleware (제품 목표) |

**확정:** **A (현재 구현)**. B는 later.  
목표 설계·API 권한 열은 B 기준을 유지하되, 구현에 B를 끌어오지 않는다.

상태: **확정 (데모 A / 목표 B later)**

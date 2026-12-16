# salon-backend

미용실 예약 플랫폼 API 서버.

## Tech stack

| 영역 | 기술 |
| --- | --- |
| Runtime | Node.js |
| Language | TypeScript |
| Framework | Express 5 |
| ORM / DB | Prisma 7, PostgreSQL |
| Validation | Zod |
| Test | Jest, ts-jest, supertest |
| Lint / Format | ESLint, Prettier |
| Git hooks | Husky, lint-staged |

> NestJS 전환은 later. 도입 시 이 README·ARCHITECTURE를 갱신한다.

## Structure

```
be/
├── docs/                      # 스펙·설계
├── prisma/
│   ├── schema.prisma          # DB SSOT
│   └── migrations/
├── src/
│   ├── app.ts                 # Express app, 라우터 마운트
│   ├── server.ts              # 서버 listen
│   ├── lib/                   # prisma client, 공통 에러 등
│   ├── middlewares/
│   └── modules/
│       └── designer/          # router → controller → service → repository
├── test/
│   ├── unit/                  # 순수 함수·규칙 (DB 없음)
│   ├── integration/           # HTTP + 실제 Postgres (supertest)
│   ├── helpers/               # app client, factories, auth cookie, DB reset
│   └── setup/                 # 테스트 env, migrate deploy, 테스트별 DB 초기화
├── docker-compose.yml         # 로컬 db / db-test / api
├── package.json
└── README.md
```

모듈 레이어: `router → controller → service → repository → Prisma`  
자세한 설계: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)

## Getting started

### 요구 사항

- Node.js (LTS 권장)
- PostgreSQL

### 설치

```bash
npm install
cp .env.example .env   # 없으면 .env를 직접 만들고 아래 변수 설정
```

### 환경 변수

| Key | 설명 |
| --- | --- |
| `PORT` | 서버 포트 (기본 `3000`) |
| `DATABASE_URL` | PostgreSQL 접속 URL |

### DB

```bash
npx prisma migrate dev
npx prisma generate
```

### 실행

```bash
npm run dev      # 개발 (ts-node-dev)
npm run build && npm start   # 프로덕션 빌드 실행
```

서버: `http://localhost:${PORT}`

## Scripts

| Script | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | `tsc` 빌드 |
| `npm start` | `dist` 실행 |
| `npm test` | 단위 + 통합 테스트 |
| `npm run test:unit` / `test:integration` | 단위만 / 통합만 |
| `npm run test:watch` | 단위 테스트 watch |
| `npm run test:db:up` / `test:db:down` | 테스트 DB 컨테이너 시작 / 삭제 |
| `npm run lint` / `lint:fix` | ESLint |
| `npm run format` / `format:check` | Prettier |

## Test

```bash
npm run test:db:up   # Docker 필요. localhost:5433 / booking_test (tmpfs)
npm test
```

- **단위** `test/unit/**/*.test.ts`: DB 없이 실행.
- **통합** `test/integration/**/*.test.ts`: `globalSetup`에서 `prisma migrate deploy`, 테스트마다 전체 테이블 `TRUNCATE`. DB를 공유하므로 `maxWorkers: 1`로 순차 실행. supertest로 `src/app.ts`에 직접 요청.
- 테스트는 개발용 `.env`를 읽지 않는다. DB는 `TEST_DATABASE_URL`(기본 `postgresql://postgres:postgres@localhost:5433/booking_test`)을 쓰며, **DB 이름이 `_test`로 끝나지 않거나 호스트가 `localhost`/`127.0.0.1`이 아니면 시작하지 않는다.**
- 메일(Resend)은 테스트에서 발송되지 않는다 (`RESEND_API_KEY` 빈 값).
- 헬퍼: `createTestClient()`, `createUser()` / `createDesigner()`, `authCookie(user)`, `parseSuccess()` / `parseFailure()`.
- CI(`.github/workflows/ci.yml`)의 `test` job이 Postgres 서비스 컨테이너로 같은 테스트를 돌린다.

## Docs

| 문서 | 내용 |
| --- | --- |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | 레이어, 인증, 예약 흐름, 모듈 |
| [docs/DATABASE.md](./docs/DATABASE.md) | 현재 Prisma ERD |
| [docs/API_SPEC.md](./docs/API_SPEC.md) | REST 초안 |
| [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) | 제품 요구사항 |
| [docs/OPEN-DECISIONS.md](./docs/OPEN-DECISIONS.md) | 미결 사항 |

스키마 SSOT: `prisma/schema.prisma`

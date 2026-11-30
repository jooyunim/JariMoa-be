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
| Test | Jest, ts-jest |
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
├── test/                      # (예정)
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
| `npm test` | Jest |
| `npm run lint` / `lint:fix` | ESLint |
| `npm run format` / `format:check` | Prettier |

## Docs

| 문서 | 내용 |
| --- | --- |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | 레이어, 인증, 예약 흐름, 모듈 |
| [docs/DATABASE.md](./docs/DATABASE.md) | 현재 Prisma ERD |
| [docs/API_SPEC.md](./docs/API_SPEC.md) | REST 초안 |
| [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) | 제품 요구사항 |
| [docs/OPEN-DECISIONS.md](./docs/OPEN-DECISIONS.md) | 미결 사항 |

스키마 SSOT: `prisma/schema.prisma`

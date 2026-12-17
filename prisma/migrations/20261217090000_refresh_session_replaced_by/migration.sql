-- RefreshSession: 로테이션 후속 세션 id (동시 갱신 유예 판단)
ALTER TABLE "RefreshSession" ADD COLUMN "replacedById" UUID;

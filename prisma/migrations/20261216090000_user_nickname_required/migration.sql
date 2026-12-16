-- User.nickname: backfill nulls then require
UPDATE "User" SET "nickname" = "name" WHERE "nickname" IS NULL;
ALTER TABLE "User" ALTER COLUMN "nickname" SET NOT NULL;

-- 同じ人が同時に2つのタスクへ打刻できないようにする
CREATE UNIQUE INDEX "TimeEntry_one_active_per_user" ON "TimeEntry" ("userId") WHERE "endedAt" IS NULL;
-- 終了時刻が開始より前になるのを防ぐ
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_valid_range" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");

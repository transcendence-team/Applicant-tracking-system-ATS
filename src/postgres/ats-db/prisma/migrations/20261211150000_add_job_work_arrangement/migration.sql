CREATE TYPE "WorkArrangement" AS ENUM ('HYBRID', 'ON_SITE');

ALTER TABLE "jobs" ADD COLUMN "work_arrangement" "WorkArrangement";

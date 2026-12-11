CREATE TYPE "WorkArrangement" AS ENUM ('HYBRID', 'ON_SITE', 'REMOTE');

ALTER TABLE "jobs" ADD COLUMN "work_arrangement" "WorkArrangement";

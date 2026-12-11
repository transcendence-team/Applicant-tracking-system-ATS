-- AlterTable
ALTER TABLE "activity_events" ADD COLUMN "job_id" INTEGER;

-- Backfill existing rows that previously stored jobId only inside JSONB metadata
UPDATE "activity_events"
SET "job_id" = ("metadata"->>'jobId')::INTEGER
WHERE "job_id" IS NULL
  AND "metadata" ? 'jobId'
  AND ("metadata"->>'jobId') ~ '^\d+$'
  AND ("metadata"->>'jobId')::BIGINT BETWEEN 1 AND 2147483647;

-- CreateIndex
CREATE INDEX "activity_events_job_id_event_type_idx" ON "activity_events"("job_id", "event_type");

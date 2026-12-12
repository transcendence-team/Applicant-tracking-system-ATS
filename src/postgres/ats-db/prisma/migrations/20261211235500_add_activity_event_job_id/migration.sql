-- AlterTable
ALTER TABLE "activity_events" ADD COLUMN "job_id" INTEGER;

-- Backfill existing rows that previously stored jobId only inside JSONB metadata
UPDATE "activity_events"
SET "job_id" = CASE
  WHEN ("metadata"->>'jobId') ~ '^[1-9]\d{0,9}$'
    AND ("metadata"->>'jobId')::BIGINT <= 2147483647
  THEN ("metadata"->>'jobId')::INTEGER
  ELSE NULL
END
WHERE "job_id" IS NULL
  AND jsonb_typeof("metadata") = 'object'
  AND "metadata" ? 'jobId'
  AND CASE
    WHEN ("metadata"->>'jobId') ~ '^[1-9]\d{0,9}$'
    THEN ("metadata"->>'jobId')::BIGINT <= 2147483647
    ELSE FALSE
  END;

-- CreateIndex
CREATE INDEX "activity_events_job_id_event_type_idx" ON "activity_events"("job_id", "event_type");

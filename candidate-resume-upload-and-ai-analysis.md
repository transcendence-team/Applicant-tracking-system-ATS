# Candidate PDF Resume Upload and Background AI Analysis

## What changed

- `POST /api/ats/resumes` accepts one PDF up to 10 MiB in the multipart `file` field. Multer checks the file type and size, and Express checks the PDF header and end marker. The API saves the file under a generated name in shared storage and records its metadata in PostgreSQL.
- `POST /api/ats/applications` accepts `jobId`, `resumeId`, and an optional `coverLetter`. It checks resume ownership, job availability, and the application deadline. A successful submission returns HTTP 201 while FastAPI parses and evaluates the resume in the background.
- PostgreSQL stores the extracted text, summary, match score, recommendation, skill matches, and `AI_ANALYSIS_READY` notifications in one transaction. After commit, `emitAiAnalysisEvent` broadcasts the result to HR and admins, and `emitNotification` sends the notification to the job creator and assigned recruiters. A worker failure marks the analysis as failed and preserves the application.

The feature uses the existing PostgreSQL schema. Background processing runs in the Express process, so an API restart can interrupt work in flight.

## Why files outside the ATS and PostgreSQL directories changed

| File | Reason |
| --- | --- |
| `src/ai-worker/main.py` | FastAPI now returns the extracted resume text so Express can save it. The worker also checks that the requested file is inside the configured shared upload directory. |
| `src/nginx/nginx.conf` | The gateway needed a larger request-body limit on the resume route so a 10 MiB PDF and its multipart overhead can reach Multer. |
| `docker-compose.yml` | Express and FastAPI need the same volume mounted at `/resume-uploads`. The worker gets a read-only mount, and Express calls it over the internal Docker network. |

## Verification

- The end-to-end test passed against the production Express entry point, migrated PostgreSQL, and the real FastAPI PDF parser. A deterministic fixture supplied the external LLM evaluation.
- The test covered invalid uploads, the exact 10 MiB boundary, resume ownership, closed jobs, concurrent duplicate applications, persisted analysis fields and notifications, recipient isolation, and worker failure.
- All five Socket.IO tests passed. They covered JWT authentication, room access, private routing, and delivery without duplicate events.
- TypeScript checks passed. The temporary test files and their npm scripts were removed after verification.

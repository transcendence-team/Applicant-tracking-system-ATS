# ATS Core Service REST & WebSocket API (`ats-api`)

Node.js 22 / Express 5 / TypeScript / Prisma 7 / Socket.io microservice owning job postings, skills, resume uploads, candidate applications, Kanban pipeline transitions, notifications, activity analytics, and real-time broadcasts.

- **Source directory:** `src/ats-service/` (ESM `"type": "module"`)
- **Internal port:** `3000`
- **Public gateway prefix:** `/api/ats/` (REST + Socket.io at `/api/ats/ws`)
- **Database:** `ats_db` (PostgreSQL 18, database `ats_core_db`)
- **Prometheus metrics (internal only):** `GET http://ats-api:3000/metrics`

---

## 1. Modular Source Layout

| Path | Responsibility |
| :--- | :--- |
| `src/server.ts` | Express app, CORS, `metricsMiddleware`, router mounts, `/api/ats/statuses`, `/api/ats/health`, `/api/ats/protected-test`, `errorHandler`, HTTP + Socket.io lifecycle & graceful shutdown |
| `src/routes/jobs.ts` | Job CRUD (`/api/ats/jobs`) + mounts `jobSkillsRouter` at `/:id/skills` |
| `src/routes/skills.ts` | Global skills catalog (`/api/ats/skills`) & job-skill links (`/:id/skills`) |
| `src/routes/resumes.ts` | Disk-streamed PDF upload, listing, and access-controlled download (`/api/ats/resumes`) |
| `src/routes/applications.ts` | Applications CRUD, withdrawal, Kanban status moves with optimistic locking, AI reanalysis (`/api/ats/applications`) |
| `src/routes/notifications.ts` | Paginated notifications, mark-read & mark-all-read (`/api/ats/notifications`) |
| `src/routes/analytics.ts` | Staff pipeline & activity metrics (`/api/ats/analytics`) |
| `src/middleware/verifyToken.ts` | RS256 JWT verification (`verifyJwt`, `verifyToken`, `extractBearerToken`) |
| `src/middleware/errorHandler.ts` | `ApiError` class & `createErrorHandler()` mapping `ApiError`, Prisma (`P2002`, `P2025`, `P2034`, `P2003`), and body-parser errors to `{ error, message }` |
| `src/utils/validation.ts` | Shared `optionalToken`, `requireStaffUser`, `requireApplicant`, pagination, enum, salary, ISO timestamp, and positive-int parsers |
| `src/utils/jobHelpers.ts` | `visibleJobs`, `jobNotFound`, `lockManagedJob` (`SELECT ... FOR UPDATE`), `jobErrorHandler` |
| `src/searchFilters.ts` | Shared `jobSearchFilters` & `searchDateRange` builders for `/jobs` and `/applications` |
| `src/activity.ts` | `recordActivity(tx, ...)` writing transactional `AuditLog` + `ActivityEvent` (with indexed `jobId`) |
| `src/resumeAnalysis.ts` | Async fire-and-forget `ai-worker` `/parse` integration, DB persistence, WebSocket broadcasts, and HR notifications |
| `src/websocket/` | Typed Socket.io server (`index.ts`, `handlers.ts`, `events.ts`, `types.ts`) |
| `src/metrics.ts` | `prom-client` HTTP, default Node.js, and WebSocket metrics |

---

## 2. REST API Endpoints

### System & Reference

| Method & Path | Access | Response |
| :--- | :--- | :--- |
| `GET /api/ats/health` | Public | `200`: `{ status: "ATS Core API is running!" }` |
| `GET /api/ats/statuses` | Public | `200`: `ApplicationStatus[]` ordered by `position ASC, id ASC` |
| `GET /api/ats/protected-test` | Bearer JWT | `200`: `{ message, user_uuid, role }` |
| `GET /metrics` | Internal only (`backend_net`) | `200`: Prometheus text exposition |

### Jobs (`/api/ats/jobs`)

Any `ROLE_HR` or `ROLE_ADMIN` can view, create, update, and delete any job (no per-recruiter ownership lock). Unauthenticated callers and `ROLE_APPLICANT` only see `status = OPEN` jobs.

| Method & Path | Access | Request / Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/ats/jobs` | Optional JWT | Query: `page` (default `1`), `limit` (`1..100`, default `20`), `skillId`, `location` (case-insensitive substring), `employmentType`, `status` (`JobStatus`), `dateFrom`, `dateTo` (matches `createdAt`) | `200`: `{ items, total, page, limit }` ordered by `id DESC` |
| `GET /api/ats/jobs/:id` | Optional JWT | — | `200`: `Job` · `404 JOB_NOT_FOUND` |
| `POST /api/ats/jobs` | `ROLE_HR`, `ROLE_ADMIN` | Required: `title` (≤250), `workArrangement` (`HYBRID \| ON_SITE \| REMOTE`). Optional: `description` (≤100k), `location` (≤250), `employmentType`, `status` (default `DRAFT`), `salaryMin`, `salaryMax` (`salaryMin <= salaryMax`), `publishedAt`, `deadline` (ISO 8601 with timezone). Unknown keys rejected. | `201` + `Location` header · Broadcasts `job:created` · Records `JOB_CREATED` activity |
| `PATCH /api/ats/jobs/:id` | `ROLE_HR`, `ROLE_ADMIN` | Non-empty subset of job fields (nullable fields accept `null`; `Serializable` transaction validates merged salary range) | `200`: Updated `Job` · Broadcasts `job:updated` · Records `JOB_UPDATED` (`oldValues` / `newValues`) · `404 JOB_NOT_FOUND` |
| `DELETE /api/ats/jobs/:id` | `ROLE_HR`, `ROLE_ADMIN` | — | `204 No Content` · Broadcasts `job:deleted` · Records `JOB_DELETED` · `404 JOB_NOT_FOUND`, `409 JOB_HAS_APPLICATIONS` (archive via `PATCH` instead) |

### Skills & Job Skills (`/api/ats/skills`, `/api/ats/jobs/:id/skills`)

| Method & Path | Access | Request / Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/ats/skills` | Bearer JWT | Query: `page`, `limit` (`1..100`) | `200`: `{ items, total, page, limit }` ordered by `name ASC` |
| `GET /api/ats/jobs/:id/skills` | Optional JWT | — | `200`: `JobSkill[]` (with nested `skill`) ordered by `skillId ASC` · `404 JOB_NOT_FOUND` |
| `POST /api/ats/jobs/:id/skills` | `ROLE_HR`, `ROLE_ADMIN` | `{ skillId, isRequired?: boolean, importance?: number \| null }` | `201`: `JobSkill` · Records `JOB_SKILL_ADDED` · `404 JOB_NOT_FOUND`, `404 SKILL_NOT_FOUND`, `409 JOB_SKILL_EXISTS` |
| `PATCH /api/ats/jobs/:id/skills/:skillId` | `ROLE_HR`, `ROLE_ADMIN` | At least one of `{ isRequired, importance }` | `200`: `JobSkill` · Records `JOB_SKILL_UPDATED` · `404 JOB_NOT_FOUND`, `404 JOB_SKILL_NOT_FOUND` |
| `DELETE /api/ats/jobs/:id/skills/:skillId` | `ROLE_HR`, `ROLE_ADMIN` | — | `204 No Content` · Records `JOB_SKILL_REMOVED` · `404 JOB_NOT_FOUND`, `404 JOB_SKILL_NOT_FOUND` |

### Resumes (`/api/ats/resumes`)

Uploads stream directly to disk (`RESUME_UPLOAD_DIR`, default `/resume-uploads` in Docker) via `multer.diskStorage` with `0o600` permissions, a **10 MiB** limit (NGINX allows `11m`), magic-byte header (`%PDF-x.y`) and tail (`%%EOF`) validation, SHA-256 hashing, and automatic file cleanup on validation/DB failure.

| Method & Path | Access | Request / Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `POST /api/ats/resumes` | `ROLE_APPLICANT` | `multipart/form-data` with single field `file` (`.pdf`, `application/pdf`, ≤10 MiB) | `201`: `{ resume: { id, userId, originalFilename, uploadedAt } }` · `400 INVALID_UPLOAD`, `400 INVALID_PDF`, `413 PDF_TOO_LARGE`, `415 PDF_REQUIRED` |
| `GET /api/ats/resumes` | `ROLE_APPLICANT` | — | `200`: `{ items: [{ id, userId, originalFilename, uploadedAt, fileSize }] }` ordered by `uploadedAt DESC` |
| `GET /api/ats/resumes/:id/download` | Owner (`ROLE_APPLICANT`) or `ROLE_HR` / `ROLE_ADMIN` | Query: `download=1` for `attachment`, omitted for `inline` preview | `200`: PDF stream with sanitized `Content-Disposition` · `404 RESUME_NOT_FOUND`, `404 RESUME_FILE_MISSING` |

### Applications & Kanban Pipeline (`/api/ats/applications`)

Applicants can only read their own applications (`userId === req.user.sub`) and do **not** receive `aiAnalyses` or internal HR `changedBy` / `comment` history fields. Staff (`ROLE_HR`, `ROLE_ADMIN`) see all applications along with the latest `aiAnalyses` entry (including `skillMatches`) and full status transition history.

| Method & Path | Access | Request / Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/ats/applications` | Bearer JWT | Query: `page`, `limit`, `jobId`, `statusId`, `status` (case-insensitive stage name), `skillId`, `location`, `employmentType`, `dateFrom`, `dateTo` (matches `appliedAt`) | `200`: `{ items, total, page, limit }` ordered by `id DESC` |
| `GET /api/ats/applications/:id` | Owner or Staff | — | `200`: Application with `status`, `job`, `resume`, `history` (staff also gets `aiAnalyses`, `changedBy`, `comment`) · `404 APPLICATION_NOT_FOUND` |
| `POST /api/ats/applications` | `ROLE_APPLICANT` | `{ jobId, resumeId, coverLetter?: string (≤10,000 chars) }` | `201`: Created application (initial stage `Applied`, `version: 1`). Creates `AiAnalysis` (`PENDING`), notifications (`APPLICATION_RECEIVED` + `NEW_APPLICANT`), `APPLICATION_CREATED` activity, emits `application:created`, and triggers async AI worker evaluation. · `404 JOB_NOT_FOUND`, `404 RESUME_NOT_FOUND`, `409 JOB_DEADLINE_PASSED`, `409 ALREADY_APPLIED` |
| `POST /api/ats/applications/:id/withdraw` | `ROLE_APPLICANT` (owner) | Optional `{ version?: number }` | `200`: Updated application in `Withdrawn` stage (`version` incremented). Emits `application:withdrawn` + `STATUS_CHANGED` notifications. · `404 APPLICATION_NOT_FOUND`, `409 VERSION_CONFLICT`, `409 INVALID_STATUS_TRANSITION`, `409 STATUS_UNCHANGED`, `503 STATUS_NOT_CONFIGURED` |
| `PATCH /api/ats/applications/:id/status` | `ROLE_HR`, `ROLE_ADMIN` | `{ statusId, version, comment?: string (≤10,000 chars) }` — **optimistic concurrency** rechecks `version` in the `UPDATE` predicate | `200`: Updated application (`version` incremented). Appends `ApplicationStatusHistory`, emits `application:moved` + `STATUS_CHANGED` notification, records `APPLICATION_MOVED`. · `404 APPLICATION_NOT_FOUND`, `404 STATUS_NOT_FOUND`, `409 VERSION_CONFLICT`, `409 INVALID_STATUS_TRANSITION` (cannot move from/to `Withdrawn`), `409 STATUS_UNCHANGED` |
| `POST /api/ats/applications/:id/reanalyze` | `ROLE_HR`, `ROLE_ADMIN` | — | `202 Accepted`: New `AiAnalysis` (`PENDING`). Dispatches async AI worker evaluation (guarded against unhandled rejections). · `400 RESUME_MISSING`, `404 APPLICATION_NOT_FOUND` |

### Notifications (`/api/ats/notifications`)

| Method & Path | Access | Request / Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/ats/notifications` | Bearer JWT | Query: `page`, `limit` (`1..100`) | `200`: `{ items, total, unreadCount, page, limit }` ordered by `createdAt DESC, id DESC` |
| `PATCH /api/ats/notifications/read-all` | Bearer JWT | — | `200`: `{ updatedCount, readAt }` · Emits `notification:read` (`{ all: true, readAt }`) if `updatedCount > 0` |
| `PATCH /api/ats/notifications/:id/read` | Bearer JWT (owner) | — | `200`: `Notification` · Emits `notification:read` (`{ notificationId, readAt }`) on first read · `404 NOTIFICATION_NOT_FOUND` |

### Analytics (`/api/ats/analytics`)

| Method & Path | Access | Query | Response & Error Codes |
| :--- | :--- | :--- | :--- |
| `GET /api/ats/analytics` | `ROLE_HR`, `ROLE_ADMIN` | Optional `jobId` (positive int) | `200`: `{ jobId, totalJobs, totalApplications, activeApplications, terminalApplications, pipeline: [{ id, name, position, isTerminal, count }], applicationsByJob: [{ jobId, count }], activity: [{ eventType, count }] }` · `404 JOB_NOT_FOUND` |

---

## 3. Search & Date Filter Rules (`src/searchFilters.ts`)

- `dateFrom` / `dateTo` accept either `YYYY-MM-DD` (date-only) or an ISO 8601 timestamp **with timezone** (`Z` or `±HH:MM`).
- Date-only `dateTo` is inclusive of the entire UTC calendar day (`< next UTC midnight`).
- `dateFrom > dateTo` returns `400 VALIDATION_FAILED`.

---

## 4. Real-Time WebSocket API (Socket.io at `/api/ats/ws`)

- **Connection URL (via NGINX):** `wss://<host>` with Socket.io `path: "/api/ats/ws"`.
- **Handshake Authentication (`authenticateSocket`):** Pass RS256 JWT in `auth: { token }` (browsers) or `Authorization: Bearer <token>` header (Node/API clients). Invalid/missing tokens are rejected with `Error("UNAUTHORIZED")`.
- **Auto-joined Rooms:**
  - `user:<lowercase-uuid>` — Every authenticated socket (personal notifications and own application updates).
  - `role:hr` — Every `ROLE_HR` and `ROLE_ADMIN` socket.
  - `job:<jobId>` — Joined explicitly by staff watching a job's Kanban board.

### Client-to-Server Events

| Event | Payload | Access | Acknowledgement (`SubscribeAck`) |
| :--- | :--- | :--- | :--- |
| `job:subscribe` | `jobId: number` (positive 32-bit int) | `ROLE_HR`, `ROLE_ADMIN` | `{ ok: true, room: "job:<id>" }` or `{ ok: false, error: "VALIDATION_FAILED" \| "FORBIDDEN", message }` |
| `job:unsubscribe` | `jobId: number` | Any authenticated user | `{ ok: true, room: "job:<id>" }` or `{ ok: false, error: "VALIDATION_FAILED", message }` |

### Server-to-Client Events

| Event | Target Rooms | Payload Fields |
| :--- | :--- | :--- |
| `job:created`, `job:updated`, `job:deleted` | All sockets if `status === "OPEN"`; otherwise `role:hr` | `{ jobId, title?, status?, createdBy?, updatedAt }` |
| `application:created`, `application:withdrawn` | `job:<jobId>`, `role:hr`, `user:<applicantId>` | `{ applicationId, jobId, userId, statusId, statusName?, version, timestamp }` |
| `application:moved` | `job:<jobId>`, `role:hr`, `user:<applicantId>` | `{ applicationId, jobId, userId, fromStatusId, toStatusId, toStatusName?, version, changedBy, changedAt }` |
| `ai:analysis_started`, `ai:analysis_ready`, `ai:analysis_failed` | `job:<jobId>`, `role:hr` *(private from applicants)* | `{ applicationId, jobId, analysisId?, status, matchScore?, recommendation?, summary?, skillMatches?, error?, timestamp }` |
| `notification:new` | `user:<recipientId>` | `{ id, userId, applicationId, type, title, message, isRead, createdAt }` |
| `notification:read` | `user:<userId>` | `{ notificationId?, all?, readAt }` |
| `notification:deleted` | `user:<userId>` | `{ notificationId?, allRead?, deletedAt }` *(emitter ready; wire when `DELETE /api/ats/notifications/:id` is added)* |

---

## 5. Conventions for Adding New Routes & Running Tests

1. Place new routers under `src/ats-service/src/routes/<domain>.ts` and mount them in `src/ats-service/src/server.ts`.
2. Reuse `src/ats-service/src/utils/validation.ts` (`parsePagination`, `parsePositiveInt`, `requireStaffUser`, `requireApplicant`, `validationError`) and throw `ApiError` from `src/ats-service/src/middleware/errorHandler.ts` — Express 5 forwards rejected async route promises automatically to error middleware.
3. Attach `createErrorHandler({ ... , passThroughUnknown: true })` on routers needing domain-specific `P2002` / `P2025` error codes so unexpected errors fall through to the global `errorHandler`.
4. Call `recordActivity(tx, ...)` inside the same Prisma transaction as state-changing writes so `audit_logs` and `activity_events` stay atomic.
5. Run typechecks and tests from `src/ats-service/`:
   ```bash
   npm run typecheck
   npm test
   ```
   - `test/search.test.ts`, `test/metrics.test.ts`, `test/websocket.test.ts` run without a database.
   - `test/ats.test.ts` and `test/ats-workflows.test.ts` run full end-to-end DB + HTTP + WebSocket workflow tests against `DATABASE_URL`.

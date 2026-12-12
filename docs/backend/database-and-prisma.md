# Databases, Prisma 7 Schema & Migrations

The ATS platform uses **two separate database containers** on `backend_net` with strict service ownership.

| Container | Engine | Database | Owner | Default Credentials (`.env.example`) |
| :--- | :--- | :--- | :--- | :--- |
| `ats_db` | PostgreSQL 18 (`postgres:18-alpine`) | `ats_core_db` | `ats-api` (Prisma 7) | `ats_admin` / `DB_PASS` |
| `auth_db` | MongoDB 8 (`mongo:8`) | `auth_service_db` | `auth-api` (Spring Data MongoDB) | `auth_admin` / `AUTH_DB_PASS` (`authSource=admin`) |

## Ownership Boundary Rule
- `auth_db` owns `users` and `auth_tokens` (see [auth-service.md](./auth-service.md)).
- `ats_db` **never** joins or declares foreign keys to `users`. Every user reference (`createdBy`, `userId`, `assignedBy`, `changedBy`) is a plain `@db.Uuid` string populated from the verified JWT `sub` claim.

---

## 1. Canonical Prisma 7 Schema (`src/postgres/ats-db/prisma/schema.prisma`)

- **Generator:** `provider = "prisma-client"`, `output = "../src/generated/prisma"`
- **Driver Adapter:** `@prisma/adapter-pg` (`new PrismaPg({ connectionString: process.env.DATABASE_URL })`) in `src/ats-service/src/prisma.ts`.
- **Schema Synchronization (`src/ats-service/scripts/prepare-schema.mjs`):**
  - The canonical schema, migrations, and `seed.ts` live under `src/postgres/ats-db/prisma/`.
  - `ats-api` copies the schema from `ATS_SCHEMA_PATH` (Docker build context `ats_schema: ./src/postgres/ats-db/prisma`, or local fallback `../../postgres/ats-db/prisma/schema.prisma`) into `src/ats-service/prisma/` before `prisma generate`, migrations, typechecks, and tests.
  - Always edit `src/postgres/ats-db/prisma/schema.prisma` — never edit generated copies under `src/ats-service/prisma/` or `src/ats-service/src/generated/`.

### Enums (10)

| Enum | Values |
| :--- | :--- |
| `EmploymentType` | `FULL_TIME`, `PART_TIME`, `CONTRACT`, `INTERNSHIP`, `FREELANCE` |
| `WorkArrangement` | `HYBRID`, `ON_SITE`, `REMOTE` |
| `JobStatus` | `DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED` |
| `ExtractionStatus` | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `AnalysisStatus` | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `Recommendation` | `STRONG_MATCH`, `MATCH`, `PARTIAL_MATCH`, `NO_MATCH` |
| `SkillMatchType` | `EXACT`, `RELATED`, `MISSING` |
| `NotificationType` | `APPLICATION_RECEIVED`, `STATUS_CHANGED`, `NEW_APPLICANT`, `AI_ANALYSIS_READY`, `JOB_ASSIGNED` |
| `GdprRequestType` | `EXPORT`, `DELETE` |
| `GdprRequestStatus` | `PENDING`, `PROCESSING`, `COMPLETED`, `REJECTED` |

### Models (15)

| Model (Table) | Key Fields | Indexes & Constraints |
| :--- | :--- | :--- |
| `Job` (`jobs`) | `id`, `createdBy` (UUID), `title`, `description`, `location`, `employmentType`, `workArrangement`, `status` (default `DRAFT`), `salaryMin`, `salaryMax`, `publishedAt`, `deadline` | `@@index([status])`, `@@index([createdBy])` |
| `JobRecruiter` (`job_recruiters`) | `jobId`, `userId` (UUID), `assignedBy` (UUID?), `assignedAt` | `@@id([jobId, userId])`, `@@index([userId])`, `onDelete: Cascade` |
| `Skill` (`skills`) | `id`, `name` (`@unique`) | Unique `name` |
| `JobSkill` (`job_skills`) | `jobId`, `skillId`, `isRequired` (default `true`), `importance` | `@@id([jobId, skillId])`, `@@index([skillId])`, `onDelete: Cascade` |
| `ApplicationStatus` (`application_statuses`) | `id`, `name` (`@unique`), `position`, `isTerminal` | Unique `name` |
| `Resume` (`resumes`) | `id`, `userId` (UUID), `originalFilename`, `storagePath`, `mimeType`, `fileSize`, `fileHash`, `uploadedAt`, `deletedAt` | `@@index([userId])`, `@@index([fileHash])` |
| `Application` (`applications`) | `id`, `jobId`, `userId` (UUID), `resumeId?`, `statusId`, `coverLetter`, `version` (default `1`, optimistic lock), `appliedAt`, `updatedAt` | `@@unique([jobId, userId])`, `@@index([statusId])`, `@@index([userId])` |
| `ApplicationStatusHistory` (`application_status_history`) | `id`, `applicationId`, `fromStatusId?`, `toStatusId`, `changedBy?` (UUID), `comment?`, `changedAt` | `@@index([applicationId])` |
| `ResumeExtraction` (`resume_extractions`) | `id`, `resumeId` (`@unique`), `rawText`, `parserVersion`, `status`, `extractedAt` | `1:1` with `Resume` |
| `AiAnalysis` (`ai_analyses`) | `id`, `applicationId`, `resumeId?`, `modelName`, `promptVersion`, `summary`, `matchScore` (`Decimal(5,2)`), `recommendation`, `analysisStatus`, `createdAt`, `completedAt` | `@@index([applicationId])` |
| `AiSkillMatch` (`ai_skill_matches`) | `id`, `aiAnalysisId`, `skillId`, `matchType`, `confidence` (`Decimal(4,3)`) | `@@index([aiAnalysisId])`, `@@index([skillId])` |
| `Notification` (`notifications`) | `id`, `userId` (UUID), `applicationId?`, `type`, `title`, `message?`, `isRead`, `createdAt`, `readAt?` | `@@index([userId, isRead])` |
| `AuditLog` (`audit_logs`) | `id`, `userId?` (UUID), `action`, `entityType?`, `entityId?`, `oldValues` (Json), `newValues` (Json), `ipAddress?`, `userAgent?`, `createdAt` | `@@index([userId])`, `@@index([entityType, entityId])` |
| `ActivityEvent` (`activity_events`) | `id`, `userId?` (UUID), `eventType`, `entityType?`, `entityId?`, `jobId?`, `metadata` (Json), `createdAt` | `@@index([userId])`, `@@index([eventType])`, `@@index([jobId, eventType])` |
| `GdprRequest` (`gdpr_requests`) | `id`, `userId` (UUID), `requestType`, `status`, `requestedAt`, `completedAt?` | `@@index([userId])` |

*(15 tables total: 12 core ATS/AI/audit models plus `JobRecruiter`, `JobSkill`, and `AiSkillMatch` join tables.)*

---

## 2. Migrations History (`src/postgres/ats-db/prisma/migrations/`)

1. `20261012164054_init` — Initial full ATS schema.
2. `20261211150000_add_job_work_arrangement` — Adds `WorkArrangement` enum (`HYBRID`, `ON_SITE`, `REMOTE`) and nullable `jobs.work_arrangement`.
3. `20261211235500_add_activity_event_job_id` — Adds `activity_events.job_id`, safely backfills positive 32-bit integer values from JSONB `metadata->>'jobId'` (with overflow guard `<= 2147483647`), and creates composite index `activity_events_job_id_event_type_idx`.

### Creating New Migrations
1. Edit `src/postgres/ats-db/prisma/schema.prisma`.
2. Generate and apply migration in dev (`make db-migrate name=<snake_case_name>`, or create SQL migration under `src/postgres/ats-db/prisma/migrations/<timestamp>_<name>/migration.sql`).
3. Verify against a fresh database with `make db-deploy && make db-seed` (also enforced automatically in `.github/workflows/database-ci.yml`).

---

## 3. Idempotent Seed Data (`src/postgres/ats-db/prisma/seed.ts`)

Running `make db-seed` (or `npm run prisma:seed` in `src/ats-service/`) safely upserts:
- **7 `ApplicationStatus` Kanban columns:**
  1. `Applied` (pos 1, non-terminal)
  2. `Screening` (pos 2, non-terminal)
  3. `Interview` (pos 3, non-terminal)
  4. `Offer` (pos 4, non-terminal)
  5. `Hired` (pos 5, terminal)
  6. `Rejected` (pos 6, terminal)
  7. `Withdrawn` (pos 7, terminal)
- **12 starter `Skill` records:** `JavaScript`, `TypeScript`, `Python`, `Java`, `Node.js`, `React`, `Next.js`, `Spring Boot`, `PostgreSQL`, `Docker`, `Git`, `SQL`.

---

## 4. Inspection Commands

```bash
# PostgreSQL (ats_db)
docker compose exec ats_db psql -U ats_admin -d ats_core_db -c '\dt'

# MongoDB (auth_db)
docker compose exec auth_db mongosh -u auth_admin -p "$AUTH_DB_PASS" \
  --authenticationDatabase admin auth_service_db --eval 'db.users.find({}, {passwordHash:0}).pretty()'

# Adminer Web UI (via NGINX)
# https://localhost/adminer/  (trailing slash required)
```

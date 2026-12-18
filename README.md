*This project has been created as part of the 42 curriculum by sbat, himousta, aboukent, nahilal.*

# [PROJECT_NAME] — Enterprise Applicant Tracking System (ATS)

---

## Table of Contents

1. [Description](#description)
2. [Instructions](#instructions)
3. [Team Information](#team-information)
4. [Project Management](#project-management)
5. [Technical Stack](#technical-stack)
6. [Database Schema](#database-schema)
7. [Features List](#features-list)
8. [Modules](#modules)
9. [Individual Contributions](#individual-contributions)
10. [Resources](#resources)
11. [Additional Documentation & Evaluation Notes](#additional-documentation--evaluation-notes)

---

## Description

**[PROJECT_NAME]** is a full-stack, microservices-based **Enterprise Applicant Tracking System (ATS)** designed to streamline end-to-end hiring for recruiters, administrators, and job seekers.

The platform centralizes job publishing, candidate applications, PDF resume management, and real-time recruitment pipeline tracking inside a unified, HTTPS-secured web application. Multiple HR agents can collaborate simultaneously on a drag-and-drop Kanban board with optimistic concurrency control, receive live WebSocket updates without refreshing the page, leverage an isolated LLM microservice for structured resume screening and streaming job-description drafting, and audit system activity through built-in analytics and Prometheus/Grafana observability.

### Key Capabilities

* **Role-Based Workspaces (RBAC):** Dedicated experiences and strict backend/route-level permissions for **Applicants** (`ROLE_APPLICANT`), **HR Staff** (`ROLE_HR`), and **Administrators** (`ROLE_ADMIN`).
* **Real-Time Collaborative Kanban Pipeline:** Drag-and-drop candidate stage transitions (`Applied → Screening → Interview → Offer → Hired → Rejected`) backed by optimistic locking (`version` checks) and instant Socket.io synchronization across all connected clients.
* **AI-Powered Screening & Drafting:** An isolated Python/FastAPI AI Worker evaluates candidate PDF resumes against job requirements (`matchScore`, `recommendation`, `summary`, per-skill `EXACT`/`RELATED`/`MISSING` matches) and streams AI-assisted job drafts with constrained field decoding, per-user rate limiting, and concurrency backpressure.
* **Complete Notifications & Advanced Search:** Real-time and persisted notifications across creation, update, and deletion events, paired with multi-criteria filtering, sorting, and pagination across jobs, applications, and audit trails.
* **GDPR Compliance & Security:** Self-service JSON personal data export, password-confirmed account erasure with cross-service cascade cleanup and audit anonymization, GDPR confirmation emails, RS256 asymmetric JWTs with `HttpOnly` refresh-token rotation, 42 Intra OAuth 2.0, and dedicated Privacy Policy (`/privacy`) and Terms of Service (`/terms`) pages.
* **Production-Grade DevOps & Monitoring:** 10 containerized services behind an NGINX TLS gateway (`:443`), partitioned across `frontend_net` and `backend_net`, instrumented with Prometheus metrics, alert rules, and a pre-provisioned Grafana dashboard.

### System Architecture

```mermaid
flowchart LR
    Browser["Browser (HTTPS / WSS :443)"] --> NGINX["NGINX Reverse Proxy (TLS 1.2/1.3)"]

    subgraph frontend_net ["frontend_net (Public-Facing Microservices)"]
        NGINX -->|"/"| Frontend["frontend (Next.js 16 SSR + React 19)"]
        NGINX -->|"/api/auth/"| AuthAPI["auth-api (Java 21 / Spring Boot)"]
        NGINX -->|"/api/ats/ & /api/ats/ws & SSE"| AtsAPI["ats-api (Node.js / Express 5 / Socket.io)"]
        NGINX -->|"/grafana/"| Grafana["grafana (:3001)"]
        NGINX -->|"/adminer/"| Adminer["adminer (:8080)"]
    end

    subgraph backend_net ["backend_net (Internal Data & AI Network)"]
        AuthAPI --> AuthDB[("auth_db (MongoDB 8)")]
        AuthAPI -->|"DELETE /internal/users/:id (X-Internal-Secret)"| AtsAPI
        AtsAPI --> AtsDB[("ats_db (PostgreSQL 18)")]
        AtsAPI -->|"POST /parse & /generate/*/stream"| AIWorker["ai-worker (Python / FastAPI)"]
        AIWorker --> LLM["Cloud LLM API (Groq / OpenAI-Compatible)"]
        Prometheus["prometheus (:9090)"] -->|"/metrics & /actuator/prometheus"| AtsAPI
        Prometheus --> AuthAPI
        Prometheus --> AIWorker
        Grafana --> Prometheus
        Adminer --> AtsDB
        Adminer --> AuthDB
    end

    AtsAPI -.->|"RW /resume-uploads"| Vol[("resume_uploads volume")]
    AIWorker -.->|"RO /resume-uploads"| Vol
```

---

## Instructions

### Prerequisites

| Tool | Minimum Version | Purpose |
| :--- | :--- | :--- |
| **Docker Engine** | 24.x+ | Builds and runs all 10 containers |
| **Docker Compose** | v2.x (`docker compose`) | Multi-container orchestration |
| **GNU Make** | 4.x+ | Single-command lifecycle & DB helpers |
| **OpenSSL** | 3.x+ | Optional: generating fresh RSA-2048 JWT keys and `INTERNAL_API_SECRET` |
| **Google Chrome** | Latest stable | Verified target browser |
| **Node.js** *(optional)* | 20+ / 22+ | Only needed if running host-side Prisma/TypeScript tests (`make ats-test`) |

> Ensure TCP port **`443`** is free on `localhost` before starting the stack.

### 1. Environment Configuration

Copy the template environment file at the repository root:

```bash
cp .env.example .env
```

Review and customize `.env` before running on an evaluation or production machine:

| Variable(s) | Required? | Description & Setup Notes |
| :--- | :---: | :--- |
| `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` | Yes | Base64-encoded PKCS#8 private key (`auth-api` only) and X.509 public key (`auth-api`, `ats-api`, `frontend`). Working development defaults are provided in `.env.example`; generate fresh RSA-2048 keys with `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 \| tee private.pem \| base64 -w 0` and `openssl rsa -in private.pem -pubout \| base64 -w 0`. |
| `INTERNAL_API_SECRET` | Yes | Shared secret protecting `DELETE /internal/users/:userId` between `auth-api` and `ats-api`. Generate with `openssl rand -hex 32`. |
| `DB_NAME`, `DB_USER`, `DB_PASS`, `DATABASE_URL` | Yes | PostgreSQL 18 (`ats_db`) credentials. Defaults work out of the box for local Docker deployment. |
| `AUTH_DB_NAME`, `AUTH_DB_USER`, `AUTH_DB_PASS` | Yes | MongoDB 8 (`auth_db`) credentials. Defaults work out of the box. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Yes | Initial `ROLE_ADMIN` account seeded automatically by `auth-api` on startup (defaults: `admin@ats.com` / `adminPassword123`). |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | For AI | Cloud LLM credentials (OpenAI-compatible / Groq). Set `LLM_API_KEY` to enable live resume evaluation and streaming job-draft generation. |
| `FT_CLIENT_ID`, `FT_CLIENT_SECRET`, `FT_REDIRECT_URI` | For 42 OAuth | 42 Intra OAuth 2.0 app credentials with redirect URI `https://localhost/login`. If left unconfigured, the app gracefully disables/guards the 42 login flow. |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `APP_BASE_URL` | Optional | SMTP settings (e.g., Gmail App Password) for live email verification, password reset, and GDPR export/deletion confirmation emails. Gracefully skipped if unconfigured. |
| `GF_SECURITY_ADMIN_USER`, `GF_SECURITY_ADMIN_PASSWORD` | Yes | Grafana admin credentials for `https://localhost/grafana/`. |

### 2. Single-Command Build & Execution

Start the entire 10-container stack with a single command:

```bash
make up
```

*(Equivalent to `docker compose up -d --build` after ensuring `.env` exists.)*

On startup:
1. `ats_db` (PostgreSQL 18) and `auth_db` (MongoDB 8) start with healthchecks.
2. `ats-api` automatically applies all Prisma migrations (`prisma migrate deploy`) and seeds the 7 Kanban statuses and 12 starter skills (`node dist/prisma/seed.js`).
3. `auth-api` connects to MongoDB, creates indexes automatically, and seeds the initial verified `ROLE_ADMIN` account.
4. `nginx` generates/loads TLS certificates and routes all HTTPS/WSS/SSE traffic on `https://localhost`.

### 3. Accessing the Application & Services

| Service | URL | Notes |
| :--- | :--- | :--- |
| **Web Application** | `https://localhost` | Accept the self-signed local TLS certificate in Chrome |
| **Privacy Policy & Terms** | `https://localhost/privacy` · `https://localhost/terms` | Publicly accessible legal pages |
| **Auth Service API** | `https://localhost/api/auth/` | Proxied to `auth-api:8080` |
| **Core ATS API & WebSockets** | `https://localhost/api/ats/` · `wss://localhost/api/ats/ws` | Proxied to `ats-api:3000` |
| **Grafana Monitoring** | `https://localhost/grafana/` | Sign in with `GF_SECURITY_ADMIN_USER` / `GF_SECURITY_ADMIN_PASSWORD` |
| **Adminer Database UI** | `https://localhost/adminer/` | Trailing `/` required; connect to `ats_db` or `auth_db` |

### 4. Useful Makefile Commands

```bash
make ps             # Check status and health of all containers
make logs           # Follow logs across all services (or: make logs s=ats-api)
make down           # Stop containers while preserving database & upload volumes
make restart        # Restart running containers
make db-check       # Verify PostgreSQL readiness and list databases
make auth-db-check  # Verify MongoDB connectivity
make db-deploy      # Manually run Prisma migrations inside ats-api
make db-seed        # Manually re-run ATS seed script inside ats-api
make ats-test       # Run ATS TypeScript typecheck & automated test suite (requires host Node)
make clean          # Stop containers and DELETE persistent volumes
make re             # Full clean rebuild from scratch (DELETES ALL DATA)
```

---

## Team Information

All four team members actively contributed as Developers alongside their assigned 42 project roles:

| 42 Login | Name | GitHub | Assigned Role(s) | Core Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| **`aboukent`** | Ayoub Boukentar | `@ayoub-bkr` | **Product Owner (PO) & Developer** | Defined product vision and user journeys across Applicant, HR, and Admin personas; prioritized backlog features; led frontend architecture, SSR, custom design system, responsive UX, and UI validation. |
| **`himousta`** | Hind Moustaid | `@MoustaidHind` | **Project Manager (PM) / Scrum Master & Developer** | Coordinated sprint planning, milestones, deadlines, and cross-service integration; led Docker Compose & NGINX gateway infrastructure, CI pipelines, Prometheus/Grafana monitoring, and backend Socket.io real-time server. |
| **`sbat`** | Salah | `@K0UM0RI` | **Technical Lead / Architect & Developer** | Defined microservices architecture, security contracts (RS256 JWT, `HttpOnly` refresh rotation, `X-Internal-Secret`), and cross-DB boundaries; led Spring Boot Auth Service, FastAPI AI Worker, GDPR compliance flows, E2E CI, and critical code reviews. |
| **`nahilal`** | Nada Hilal | `@Ayuuuuur` | **Developer** | Designed and maintained the canonical PostgreSQL / Prisma 7 database schema, migrations, and seeding; implemented the Core ATS REST API (jobs, skills, Kanban applications, resumes/avatars, notifications, advanced search, analytics/audit logs, AI proxy, and internal user cleanup). |

---

## Project Management

### Workflow & Task Organization

* **Work Breakdown:** Project scope was decomposed into module-aligned milestones and granular tasks tracked in **GitHub Projects** (Kanban board and roadmap views) and **GitHub Issues**, cross-referenced against [ROADMAP_125_POINTS.md](ROADMAP_125_POINTS.md) to verify every mandatory baseline and module sub-requirement before merge.
* **Branching & Code Review Discipline ([RULES.md](RULES.md)):**
  * Protected integration branch `dev` and release branch `main` (no direct pushes to `main`).
  * Prefixed kebab-case branches (`feature/*`, `bugfix/*`, `docs/*`, `refactor/*`) with imperative conventional commit messages (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `ci:`, `chore:`).
  * Mandatory Pull Request peer review (minimum 1 teammate approval, no self-merging) enforced alongside automated GitHub Actions CI checks (`auth-ci.yml`, `database-ci.yml`, `frontend-ci.yml`, `e2e-ci.yml`).
* **Sync & Communication:**
  * **GitHub** (Projects, Issues, Pull Requests, Reviews, and Actions) for all asynchronous planning, task assignment, code review, and CI verification.
  * **Discord** for synchronous voice/text standups, architecture reviews, live debugging sessions, and pre-defense integration demos.

---

## Technical Stack

### Frontend
* **Next.js `16.4.5` (App Router, `reactCompiler: true`) & React `19.3.0`** — Server-Side Rendering (SSR), server route guards (`proxy.ts`), SEO metadata, and zero-boilerplate client/server composition.
* **TypeScript `5` & Tailwind CSS `4`** — End-to-end static typing and a custom `@theme` design token system powering 16 reusable UI primitives (`src/frontend/components/ui/`).
* **`socket.io-client` `4.8.4`** — Persistent authenticated WebSocket provider (`useSocket`) with automatic expired-token refresh and reconnection sync.

### Backend Microservices
* **Auth / IAM Service (`auth-api`):** **Java `21`**, **Spring Boot `4.1.1`**, **Spring Data MongoDB**, **JJWT** (RS256 asymmetric signing), **Spring Mail** (SMTP), **Spring Boot Actuator + Micrometer Prometheus**.
* **Core ATS & WebSocket Service (`ats-api`):** **Node.js `20`**, **Express `5.3.0`**, **TypeScript `5.6`**, **Prisma `7.10.0`** (`@prisma/adapter-pg`), **Socket.io `4.8.4`**, **`multer` `2.5.0`** (disk-streamed uploads), **`sharp` `0.35.5`** (image validation/processing), **`prom-client` `15.1.3`**.
* **AI Worker Service (`ai-worker`):** **Python `3`**, **FastAPI**, **Async OpenAI SDK** (Groq cloud LLM), **Pydantic** (constrained JSON decoding), **PyPDF** (PDF text extraction), **`prometheus-client`**.

### Databases & Why They Were Chosen
* **PostgreSQL `18` (`ats_db`, managed by Prisma 7):** Chosen for the core ATS domain because recruiting workflows are inherently relational and transactional — jobs, required skills, applications, Kanban stage transitions, status history, AI skill matches, notifications, audit diffs, and GDPR records require strict foreign keys, unique constraints (`(jobId, userId)`), `RepeatableRead` transactions, `FOR UPDATE` row locks, and complex multi-filter search queries.
* **MongoDB `8` (`auth_db`, managed by Spring Data MongoDB):** Chosen for the identity microservice to decouple authentication/user profiles from ATS domain tables, accommodate evolving profile metadata cleanly, and leverage native **MongoDB TTL indexes** (`expireAfter = "0s"`) to automatically purge expired refresh, email-verification, and password-reset tokens.

### Infrastructure, Gateway & Observability
* **NGINX (TLS 1.2/1.3):** Single HTTPS entrypoint (`:443`) terminating TLS, proxying REST APIs, upgrading WebSockets (`/api/ats/ws`, `/grafana/`), disabling buffering (`proxy_buffering off`) for SSE AI streams (`/api/ats/ai/stream`, `/api/ats/ai/job-draft/stream`), enforcing `11m` upload limits, and blocking `/internal/` routes from external ingress.
* **Docker Compose:** 10-container topology segmented into `frontend_net` (public-facing services) and `backend_net` (databases, AI worker, Prometheus), plus 5 named volumes (`auth_data`, `ats_data`, `resume_uploads`, `prometheus_data`, `grafana_data`).
* **Prometheus & Grafana:** Automated scraping across `ats-api`, `auth-api`, and `ai-worker`, custom latency histograms, 4 alert rules (`ServiceDown`, `HighHttp5xxRate`, `HighApiLatencyP95`, `AiWorkerEvaluationFailures`), and a provisioned 10-panel Grafana dashboard.

### Justification of Major Technical Choices
1. **Polyglot Microservices with Strict Ownership:** Separating `auth-api` (Java), `ats-api` (Node.js/TS), and `ai-worker` (Python) lets each service use its strongest ecosystem (Spring Security/Data, Prisma/Socket.io, FastAPI/LLM tooling) while isolating failure domains and resource limits.
2. **Asymmetric RS256 JWT + `HttpOnly` Refresh Cookies:** Only `auth-api` holds `JWT_PRIVATE_KEY`. `ats-api` and `frontend` verify tokens locally with `JWT_PUBLIC_KEY` (zero per-request network round-trips to `auth-api`), while short-lived access tokens (`15m`) rotate silently via SHA-256-hashed `HttpOnly` refresh cookies (`7d`).
3. **Cross-Database UUID Boundary:** Rather than coupling databases with cross-DB joins, every user reference in PostgreSQL (`userId`, `createdBy`, `assignedBy`, `changedBy`) is a plain `@db.Uuid` populated exclusively from the verified JWT `sub` claim. Account erasure uses an internal, timing-safe `X-Internal-Secret` endpoint (`DELETE /internal/users/:userId`) unreachable from NGINX.
4. **Shared Read-Only Upload Volume:** `ats-api` streams validated PDFs to `resume_uploads` (`0o600`), while `ai-worker` mounts the same volume **read-only** with `appuser` pinned to UID/GID `1000` so it can read PDFs directly without transferring large binaries over HTTP or gaining write access.

---

## Database Schema

The platform uses **two isolated databases** connected strictly by logical UUID references (`auth_db.users.id` ↔ PostgreSQL `@db.Uuid` columns — never cross-database foreign keys).

### Visual Entity-Relationship Diagram

```mermaid
erDiagram
    %% Auth Database (MongoDB 8 - auth_db)
    USERS_MONGO {
        uuid id PK
        string email UK
        string passwordHash
        string role
        string firstName
        string lastName
        boolean emailVerified
        boolean active
        datetime lastLoginAt
        datetime createdAt
    }

    AUTH_TOKENS_MONGO {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        string type
        datetime expiresAt
        boolean used
        datetime createdAt
    }

    USERS_MONGO ||--o{ AUTH_TOKENS_MONGO : "owns (TTL tokens)"

    %% Core ATS Database (PostgreSQL 18 - ats_db)
    JOBS {
        int id PK
        uuid createdBy
        string title
        text description
        string location
        enum employmentType
        enum workArrangement
        enum status
        int salaryMin
        int salaryMax
        datetime deadline
        datetime createdAt
    }

    JOB_RECRUITERS {
        int jobId PK,FK
        uuid userId PK
        uuid assignedBy
        datetime assignedAt
    }

    SKILLS {
        int id PK
        string name UK
    }

    JOB_SKILLS {
        int jobId PK,FK
        int skillId PK,FK
        boolean isRequired
        int importance
    }

    APPLICATION_STATUSES {
        int id PK
        string name UK
        int position
        boolean isTerminal
    }

    RESUMES {
        int id PK
        uuid userId
        string originalFilename
        string storagePath
        string mimeType
        int fileSize
        string fileHash
        datetime uploadedAt
        datetime deletedAt
    }

    RESUME_EXTRACTIONS {
        int id PK
        int resumeId UK,FK
        text rawText
        string parserVersion
        enum status
        datetime extractedAt
    }

    APPLICATIONS {
        int id PK
        int jobId FK
        uuid userId
        int resumeId FK
        int statusId FK
        text coverLetter
        int version
        datetime appliedAt
    }

    APPLICATION_STATUS_HISTORY {
        int id PK
        int applicationId FK
        int fromStatusId FK
        int toStatusId FK
        uuid changedBy
        text comment
        datetime changedAt
    }

    AI_ANALYSES {
        int id PK
        int applicationId FK
        int resumeId FK
        string modelName
        text summary
        decimal matchScore
        enum recommendation
        enum analysisStatus
        datetime createdAt
    }

    AI_SKILL_MATCHES {
        int id PK
        int aiAnalysisId FK
        int skillId FK
        enum matchType
        decimal confidence
    }

    NOTIFICATIONS {
        int id PK
        uuid userId
        int applicationId FK
        enum type
        string title
        text message
        boolean isRead
        datetime createdAt
    }

    AUDIT_LOGS {
        int id PK
        uuid userId
        string action
        string entityType
        string entityId
        json oldValues
        json newValues
        datetime createdAt
    }

    ACTIVITY_EVENTS {
        int id PK
        uuid userId
        string eventType
        string entityType
        string entityId
        int jobId
        json metadata
        datetime createdAt
    }

    GDPR_REQUESTS {
        int id PK
        uuid userId
        enum requestType
        enum status
        datetime requestedAt
        datetime completedAt
    }

    JOBS ||--o{ JOB_RECRUITERS : "assigns"
    JOBS ||--o{ JOB_SKILLS : "requires"
    SKILLS ||--o{ JOB_SKILLS : "tagged in"
    JOBS ||--o{ APPLICATIONS : "receives"
    RESUMES ||--o| RESUME_EXTRACTIONS : "extracted into"
    RESUMES ||--o{ APPLICATIONS : "attached to"
    APPLICATION_STATUSES ||--o{ APPLICATIONS : "current stage"
    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : "tracks transitions"
    APPLICATION_STATUSES ||--o{ APPLICATION_STATUS_HISTORY : "from/to stage"
    APPLICATIONS ||--o{ AI_ANALYSES : "evaluated by"
    RESUMES ||--o{ AI_ANALYSES : "source resume"
    AI_ANALYSES ||--o{ AI_SKILL_MATCHES : "produces"
    SKILLS ||--o{ AI_SKILL_MATCHES : "matched skill"
    APPLICATIONS ||--o{ NOTIFICATIONS : "triggers"
```

### Auth Database (`auth_db` — MongoDB 8)

| Collection | Key Fields & Data Types | Indexes & Notes |
| :--- | :--- | :--- |
| `users` | `id` (`UUID`, PK / JWT `sub`), `email` (`String`), `passwordHash` (`String`, BCrypt, `@JsonIgnore`), `role` (`ROLE_APPLICANT \| ROLE_HR \| ROLE_ADMIN`), `firstName`, `lastName`, `emailVerified` (`boolean`), `active` (`boolean`), `phone`, `location`, `linkedinUrl`, `githubUrl`, `portfolioUrl`, `bio`, `department`, `jobTitle`, `lastLoginAt`, `createdAt`, `updatedAt` | Unique index on `email` (lowercased/trimmed). Standard UUID representation. |
| `auth_tokens` | `id` (`UUID`, PK), `userId` (`UUID`), `tokenHash` (`String`, SHA-256 hex), `type` (`EMAIL_VERIFICATION \| PASSWORD_RESET \| REFRESH`), `expiresAt` (`Instant`), `used` (`boolean`), `createdAt` (`LocalDateTime`) | Unique index on `tokenHash`; MongoDB TTL index on `expiresAt` (`expireAfter = "0s"`). |

### Core ATS Database (`ats_db` — PostgreSQL 18 / Prisma 7)

Canonical schema: [src/postgres/ats-db/prisma/schema.prisma](src/postgres/ats-db/prisma/schema.prisma) (15 tables, 10 enums).

| Table (Prisma Model) | Key Fields & Data Types | Constraints & Relationships |
| :--- | :--- | :--- |
| `jobs` (`Job`) | `id` (`Int` PK), `createdBy` (`Uuid`), `title`, `description`, `location`, `employmentType`, `workArrangement`, `status` (`DRAFT` default), `salaryMin`/`salaryMax` (`Int?`), `publishedAt`, `deadline` | Indexes on `[status]`, `[createdBy]`. One-to-many with `applications`, `job_skills`, `job_recruiters`. |
| `job_recruiters` (`JobRecruiter`) | `jobId` (`Int`), `userId` (`Uuid`), `assignedBy` (`Uuid?`), `assignedAt` | Composite PK `[jobId, userId]`; FK `jobId` cascades; index `[userId]`. |
| `skills` (`Skill`) | `id` (`Int` PK), `name` (`String` unique) | Referenced by `job_skills` and `ai_skill_matches`. Seeded with 12 core tech skills. |
| `job_skills` (`JobSkill`) | `jobId` (`Int`), `skillId` (`Int`), `isRequired` (`Boolean`), `importance` (`Int?`) | Composite PK `[jobId, skillId]`; cascades on delete. |
| `application_statuses` (`ApplicationStatus`) | `id` (`Int` PK), `name` (`String` unique), `position` (`Int`), `isTerminal` (`Boolean`) | Seeded with 7 stages: `Applied`, `Screening`, `Interview`, `Offer`, `Hired`, `Rejected`, `Withdrawn`. |
| `resumes` (`Resume`) | `id` (`Int` PK), `userId` (`Uuid`), `originalFilename`, `storagePath`, `mimeType`, `fileSize` (`Int`), `fileHash`, `uploadedAt`, `deletedAt` | Soft-deleted (`deletedAt`) for history preservation; disk file unlinked on delete or account erasure. Indexes `[userId]`, `[fileHash]`. |
| `resume_extractions` (`ResumeExtraction`) | `id` (`Int` PK), `resumeId` (`Int` unique), `rawText`, `parserVersion`, `status`, `extractedAt` | 1:1 with `resumes` (cascade delete). |
| `applications` (`Application`) | `id` (`Int` PK), `jobId` (`Int`), `userId` (`Uuid`), `resumeId` (`Int?`), `statusId` (`Int`), `coverLetter`, `version` (`Int`, optimistic lock), `appliedAt`, `updatedAt` | Unique `[jobId, userId]` prevents duplicate applications. `resumeId` uses `SetNull`; `statusId` uses `Restrict`. |
| `application_status_history` (`ApplicationStatusHistory`) | `id` (`Int` PK), `applicationId` (`Int`), `fromStatusId` (`Int?`), `toStatusId` (`Int`), `changedBy` (`Uuid?`), `comment`, `changedAt` | Full audit trail of every Kanban stage move with HR notes. |
| `ai_analyses` (`AiAnalysis`) | `id` (`Int` PK), `applicationId` (`Int`), `resumeId` (`Int?`), `modelName`, `promptVersion`, `summary`, `matchScore` (`Decimal(5,2)`), `recommendation`, `analysisStatus`, `createdAt`, `completedAt` | Stores LLM screening evaluations per application. |
| `ai_skill_matches` (`AiSkillMatch`) | `id` (`Int` PK), `aiAnalysisId` (`Int`), `skillId` (`Int`), `matchType` (`EXACT \| RELATED \| MISSING`), `confidence` (`Decimal(4,3)`) | Detailed skill-by-skill matching breakdown per AI analysis. |
| `notifications` (`Notification`) | `id` (`Int` PK), `userId` (`Uuid`), `applicationId` (`Int?`), `type` (`NotificationType`), `title`, `message`, `isRead`, `createdAt`, `readAt` | Index `[userId, isRead]` for fast unread badges and pagination. |
| `audit_logs` (`AuditLog`) | `id` (`Int` PK), `userId` (`Uuid?`), `action`, `entityType`, `entityId`, `oldValues` (`Json?`), `newValues` (`Json?`), `ipAddress`, `userAgent`, `createdAt` | Immutable before/after JSON diffs; `userId` anonymized to `null` upon GDPR deletion. |
| `activity_events` (`ActivityEvent`) | `id` (`Int` PK), `userId` (`Uuid?`), `eventType`, `entityType`, `entityId`, `jobId` (`Int?`), `metadata` (`Json?`), `createdAt` | Powers recruiting trend charts and staff recent-activity feeds. |
| `gdpr_requests` (`GdprRequest`) | `id` (`Int` PK), `userId` (`Uuid`), `requestType` (`EXPORT \| DELETE`), `status` (`PENDING \| PROCESSING \| COMPLETED \| REJECTED`), `requestedAt`, `completedAt` | Tracks user GDPR export and deletion operations. |

**Prisma Enums (10):** `EmploymentType`, `WorkArrangement`, `JobStatus`, `ExtractionStatus`, `AnalysisStatus`, `Recommendation`, `SkillMatchType`, `NotificationType` (11 action types), `GdprRequestType`, `GdprRequestStatus`.

---

## Features List

| Feature | Functionality Summary | Team Member(s) |
| :--- | :--- | :--- |
| **Authentication, Sessions & 42 OAuth 2.0** | Email/password registration & login (BCrypt), RS256 access tokens (`15m`), `HttpOnly` SHA-256 refresh-token rotation (`7d`) with single-flight client `authFetch`, email verification, password reset, password change, and 42 Intra OAuth 2.0 sign-in with automatic account provisioning and unconfigured-env guard. | `sbat`, `aboukent` |
| **Role-Based Access Control (RBAC) & User Management** | Three-tier roles (`ROLE_APPLICANT`, `ROLE_HR`, `ROLE_ADMIN`) enforced in `auth-api`, `ats-api`, Next.js `proxy.ts`, and Server Components; Admin User CRUD (`/dashboard/users`) with role/status management, self-lockout guard, and cross-service deletion cleanup. | `sbat`, `aboukent`, `nahilal` |
| **Job Postings & Skills Catalog** | Full HR/Admin CRUD for job postings (`DRAFT`/`OPEN`/`CLOSED`/`ARCHIVED`), work arrangements (`REMOTE`/`HYBRID`/`ON_SITE`), 5 employment types, recruiter assignments, archive fallback when applications exist (`409`), and dynamic skills catalog with required/preferred tagging. | `nahilal`, `aboukent`, `sbat` |
| **Applicant Job Discovery & Applications** | SSR-loaded job browsing (`BrowseJobs`) with job detail modal, resume selection/inline upload, cover letter submission, duplicate-apply prevention, live application stage tracker (`MyApplications`), and self-service withdrawal. | `aboukent`, `nahilal`, `sbat` |
| **Real-Time Collaborative Kanban Pipeline** | 6-column HR/Admin drag-and-drop & dropdown Kanban board with optimistic locking (`version` + `409 VERSION_CONFLICT` recovery), status history notes, candidate detail drawer, and live Socket.io room synchronization (`job:<id>`, `role:hr`, `user:<uuid>`). | `himousta`, `nahilal`, `aboukent`, `sbat` |
| **AI Resume Screening & Streaming Job Assistant** | Manual staff-triggered PDF resume evaluation (`POST /api/ats/applications/:id/analyze` & `/reanalyze`) returning `matchScore`, `recommendation`, `summary`, and skill matches; plus interactive `AiJobAssistant` (`POST /api/ats/ai/job-draft/stream`) using two-phase constrained decoding + token-by-token plain-text SSE streaming, stop/abort support, per-user rate limits (`429`), and queue backpressure. | `sbat`, `nahilal`, `aboukent` |
| **Secure File Upload & Management (PDF & Images)** | Disk-streamed PDF resume uploads (`10 MB`, `%PDF-`/`%%EOF` magic-byte check) and PNG/JPEG/WebP avatar uploads (`5 MB`, `sharp` validation) with client/server validation, `XMLHttpRequest` `0%–100%` progress bars, inline PDF/avatar previews, authenticated downloads, live `AvatarProvider` Topbar sync, and file deletion + disk purge. | `nahilal`, `aboukent`, `sbat`, `himousta` |
| **Complete Notification System** | Real-time Socket.io + persisted PostgreSQL notifications covering job, resume, application, and AI events (`11` notification types), live Sidebar unread counter, toast popups, and a full `NotificationsCenter` with All/Unread tabs, mark-read, single/bulk clear-read, pagination, and deep-links. | `nahilal`, `himousta`, `aboukent`, `sbat` |
| **Advanced Search, Filtering & Pagination** | URL-synced keyword search (`q`), multi-criteria filters (location, employment type, work arrangement, salary overlap, `24h`/`7d`/`30d` posted-date presets, date ranges, status, AI recommendation including `NOT_ANALYZED`), deterministic sorting (`nulls: last`), and reusable `Pagination`. | `nahilal`, `aboukent`, `sbat` |
| **Custom Design System & Responsive UI** | Tailwind v4 `@theme` design tokens (palette, Poppins typography, focus rings) and **16 reusable, typed UI components** (`src/frontend/components/ui/`), with responsive mobile `<dialog>` navigation drawer and bottom-sheet filter panels across mobile, tablet, and desktop. | `aboukent`, `sbat` |
| **Analytics & Admin Audit Trail** | Admin dashboard combining ATS recruiting KPIs, daily application trend charts (`7d`/`30d`/`All`), AI recommendation breakdowns, recent activity feed, and PII-free platform user stats (`GET /api/auth/stats`), plus filterable `/dashboard/audit` logs with expandable Before/After JSON diff viewer. | `nahilal`, `sbat`, `aboukent` |
| **GDPR Compliance & Legal Pages** | Dedicated ATS-specific `/privacy` and `/terms` pages linked across auth and dashboard views; self-service `"Download My Data (JSON)"` combining auth + ATS records, GDPR request history, password-confirmed account erasure with cross-service cascade delete/anonymization, and SMTP confirmation emails. | `sbat`, `nahilal`, `himousta`, `aboukent` |
| **Monitoring, Alerting & CI/CD** | Prometheus metrics across `ats-api`, `auth-api`, and `ai-worker`; 4 alert rules + Grafana Unified Alerting; provisioned 10-panel Grafana dashboard behind `/grafana/`; hardened multi-stage non-root Dockerfiles; and 4 GitHub Actions CI workflows (`auth-ci`, `database-ci`, `frontend-ci`, `e2e-ci`). | `himousta`, `sbat` |

---

## Modules

### Scoreboard & Point Calculation

The project implements **15 standard modules from Chapter IV** totaling **21 points** (**6 Major × 2 pts = 12 pts** + **9 Minor × 1 pt = 9 pts**):
* **Mandatory requirement:** 14 points
* **Maximum bonus:** +5 points (19 points total for **125 / 100**)
* **Safety buffer:** +2 additional fully implemented points

| # | Category | Module | Type | Points | Contributors |
| :-: | :--- | :--- | :---: | :-: | :--- |
| 1 | **IV.1 Web** | Use a framework for both the frontend and backend | Major | **2** | `aboukent`, `sbat`, `nahilal`, `himousta` |
| 2 | **IV.1 Web** | Implement real-time features using WebSockets | Major | **2** | `himousta`, `aboukent`, `sbat`, `nahilal` |
| 3 | **IV.3 User Management** | Advanced permissions system (RBAC + User CRUD) | Major | **2** | `sbat`, `aboukent`, `nahilal` |
| 4 | **IV.4 Artificial Intelligence** | Implement a complete LLM system interface | Major | **2** | `sbat`, `nahilal`, `aboukent` |
| 5 | **IV.7 DevOps** | Backend as microservices | Major | **2** | `himousta`, `sbat`, `nahilal` |
| 6 | **IV.7 DevOps** | Monitoring system with Prometheus and Grafana | Major | **2** | `himousta`, `sbat` |
| 7 | **IV.1 Web** | Use an ORM for the database | Minor | **1** | `nahilal`, `sbat` |
| 8 | **IV.1 Web** | Complete notification system (create/update/delete) | Minor | **1** | `nahilal`, `himousta`, `aboukent`, `sbat` |
| 9 | **IV.1 Web** | Server-Side Rendering (SSR) | Minor | **1** | `aboukent`, `sbat`, `himousta` |
| 10 | **IV.1 Web** | Custom-made design system (≥10 reusable components) | Minor | **1** | `aboukent`, `sbat` |
| 11 | **IV.1 Web** | Advanced search (filters, sorting, pagination) | Minor | **1** | `nahilal`, `aboukent`, `sbat` |
| 12 | **IV.1 Web** | File upload and management system | Minor | **1** | `nahilal`, `aboukent`, `sbat`, `himousta` |
| 13 | **IV.3 User Management** | Remote authentication with OAuth 2.0 (42 Intra) | Minor | **1** | `sbat`, `aboukent` |
| 14 | **IV.3 User Management** | User activity analytics and insights dashboard | Minor | **1** | `nahilal`, `sbat`, `aboukent` |
| 15 | **IV.8 Data & Analytics** | GDPR compliance features | Minor | **1** | `sbat`, `nahilal`, `himousta`, `aboukent` |
| | **TOTAL** | **6 Major (12 pts) + 9 Minor (9 pts)** | | **21 pts** | *(14 Mandatory + 5 Bonus + 2 Buffer)* |

### Module Justifications & Implementation Details

#### Major Modules (2 Points Each)

1. **Web Frameworks (`IV.1 Web` — 2 pts)** — *`aboukent`, `sbat`, `nahilal`, `himousta`*
   * **Justification:** Enterprise recruiting workflows require structured routing, SSR, dependency injection, schema validation, and middleware pipelines across both UI and backend services.
   * **Implementation:** Frontend built with **Next.js 16 (App Router) + React 19** (`src/frontend/`); backend built with **Spring Boot 4** (`src/auth-service/`), **Express 5** (`src/ats-service/`), and **FastAPI** (`src/ai-worker/`).

2. **Real-Time Features via WebSockets (`IV.1 Web` — 2 pts)** — *`himousta`, `aboukent`, `sbat`, `nahilal`*
   * **Justification:** Multiple HR agents and applicants view the same job postings and Kanban pipeline simultaneously; real-time broadcasting eliminates stale screens and stage-move conflicts.
   * **Implementation:** **Socket.io** mounted inside `ats-api` at `/api/ats/ws` (proxied over WSS by NGINX) with RS256 handshake authentication, scoped rooms (`user:<uuid>`, `role:hr`, `job:<id>`), graceful shutdown, deleted-user socket disconnection, and typed events (`job:*`, `application:*`, `ai:*`, `notification:*`). Client `SocketProvider` (`src/frontend/hooks/useSocket.tsx`) handles expired-JWT refresh reconnection and live state updates across HR, Admin, and Applicant views.

3. **Advanced Permissions System (`IV.3 User Management` — 2 pts)** — *`sbat`, `aboukent`, `nahilal`*
   * **Justification:** An ATS handles sensitive candidate resumes and hiring decisions; strict separation between Applicants, HR Staff, and Admins is essential for confidentiality and operational safety.
   * **Implementation:** Three distinct roles (`ROLE_APPLICANT`, `ROLE_HR`, `ROLE_ADMIN`) embedded in RS256 JWT claims and enforced at every layer: Spring Boot IAM CRUD (`GET/PATCH/DELETE /api/auth/users/{id}`, `POST /api/auth/create-user`), Express `verifyToken` + role/ownership guards, Next.js `proxy.ts` + `requireServerRole()`, distinct Sidebar/dashboard views, and Admin User Management UI (`/dashboard/users`) with self-lockout protection.

4. **Complete LLM System Interface (`IV.4 Artificial Intelligence` — 2 pts)** — *`sbat`, `nahilal`, `aboukent`*
   * **Justification:** Resume screening and writing structured job postings are the two highest-friction tasks for recruiters; integrating an LLM directly into those workflows adds concrete product value.
   * **Implementation:** Isolated FastAPI `ai-worker` (`src/ai-worker/`) communicating with an OpenAI-compatible cloud LLM API (Groq):
     * **Structured Resume Evaluation (`POST /parse`):** Extracts PDF text via PyPDF and outputs validated `matchScore`, `recommendation`, `summary`, and skill matches.
     * **User-Input Streaming Generation (`POST /generate/stream` & `POST /generate/job-draft/stream`):** Two-phase constrained Pydantic field decoding + live plain-text SSE description streaming (`X-Accel-Buffering: no` / NGINX `proxy_buffering off`) consumed by `AiJobAssistant.tsx` with mid-stream `AbortController` cancellation.
     * **Rate Limiting & Error Handling:** Per-user `aiRateLimit()` middleware in `ats-api` (`429 RATE_LIMIT_EXCEEDED` + `Retry-After`), `FOR UPDATE` concurrency guards (`409 ANALYSIS_IN_PROGRESS`), and `ai-worker` semaphore queue timeouts (`429 AI_WORKER_BUSY`).

5. **Backend as Microservices (`IV.7 DevOps` — 2 pts)** — *`himousta`, `sbat`, `nahilal`*
   * **Justification:** Isolating identity, core ATS CRUD/WebSockets, and CPU/LLM-heavy PDF processing enables independent scaling, polyglot tech selection, strict network segmentation, and fault containment.
   * **Implementation:** Single-responsibility services (`auth-api`, `ats-api`, `ai-worker`) plus dedicated databases (`auth_db`, `ats_db`) behind `nginx`, segmented across `frontend_net` and `backend_net` in [docker-compose.yml](docker-compose.yml), communicating via REST/SSE contracts and authenticated internal cleanup (`X-Internal-Secret`).

6. **Monitoring System with Prometheus & Grafana (`IV.7 DevOps` — 2 pts)** — *`himousta`, `sbat`*
   * **Justification:** Operating 10 containers and external LLM calls requires real-time visibility into API latency, error rates, WebSocket concurrency, and AI evaluation failures.
   * **Implementation:** Prometheus scrapes `ats-api` (`/metrics`, `prom-client`), `auth-api` (`/actuator/prometheus`), and `ai-worker` (`/metrics`, `prometheus-client`). Includes 4 alert rules (`src/monitoring/prometheus/alert.rules.yml`), Grafana Unified Alerting (`src/monitoring/grafana/provisioning/alerting/alerts.yml`), and a pre-provisioned 10-panel Grafana dashboard accessible behind `https://localhost/grafana/`.

#### Minor Modules (1 Point Each)

7. **ORM / ODM for the Database (`IV.1 Web` — 1 pt)** — *`nahilal`, `sbat`*
   * **Justification:** Type-safe schema migrations, query builders, and entity validation prevent SQL injection and runtime schema drift across both databases.
   * **Implementation:** **Prisma 7** (`@prisma/adapter-pg`) with canonical schema/migrations in `src/postgres/ats-db/prisma/` for PostgreSQL, paired with **Spring Data MongoDB** (`@Document`, repositories, automatic TTL/unique indexes) for MongoDB.

8. **Complete Notification System (`IV.1 Web` — 1 pt)** — *`nahilal`, `himousta`, `aboukent`, `sbat`*
   * **Justification:** Both candidates and recruiters need immediate feedback whenever jobs, resumes, applications, or AI evaluations are created, updated, or deleted.
   * **Implementation:** 11 `NotificationType` values persisted in PostgreSQL via `publishNotifications()` and pushed live over Socket.io (`notification:new`, `notification:read`, `notification:deleted`). Exposed via full REST CRUD (`/api/ats/notifications`, mark-read, mark-all-read, delete, bulk clear-read) and rendered in `NotificationsCenter.tsx` with All/Unread tabs, deep-links, toasts, and live Sidebar badge.

9. **Server-Side Rendering — SSR (`IV.1 Web` — 1 pt)** — *`aboukent`, `sbat`, `himousta`*
   * **Justification:** Server-rendering initial authenticated views and route metadata improves first-paint performance, prevents layout flash, and guarantees role validation before HTML reaches the browser.
   * **Implementation:** Next.js 16 App Router Server Components fetching internal backend services (`ATS_API_URL`, `AUTH_API_URL`) via `src/frontend/utils/serverFetch.ts`, RS256 server session checks (`utils/jwt.ts`, `proxy.ts`, `/session/refresh`), and route-level `metadata` / `title.template`.

10. **Custom-Made Design System (`IV.1 Web` — 1 pt)** — *`aboukent`, `sbat`*
    * **Justification:** A consistent, accessible UI library prevents styling drift across 3 role dashboards and keeps interactive elements (dialogs, filter panels, forms) keyboard-accessible and responsive.
    * **Implementation:** Custom Tailwind v4 `@theme` color palette, Poppins typography, and **16 reusable typed components** in `src/frontend/components/ui/` (`Avatar`, `Badge`/`CountBadge`, `Button`, `ConfirmDialog`, `EmptyState`, `FeedbackMessage`, `FileUploadButton`, `FilterBar`, `FilterTabs`, `Input`, `Modal`, `Pagination`, `ProgressBar`, `SectionCard`, `Select`, `Textarea`) adopted across all views.

11. **Advanced Search (`IV.1 Web` — 1 pt)** — *`nahilal`, `aboukent`, `sbat`*
    * **Justification:** High-volume job boards and hiring pipelines are unusable without fast, combinable filtering, deterministic sorting, and pagination.
    * **Implementation:** `src/ats-service/src/searchFilters.ts` supports keyword search (`q`), location, employment type, work arrangement, salary range overlap, posted-date presets (`24h`/`7d`/`30d`), date ranges, status, AI recommendation (`NOT_ANALYZED`), deterministic sorting (`nulls: last`), and pagination (`page`, `limit`, `total`, `totalPages`), wired to URL-synced `JobFilterBar`, `FilterBar`, and `Pagination` components.

12. **File Upload & Management System (`IV.1 Web` — 1 pt)** — *`nahilal`, `aboukent`, `sbat`, `himousta`*
    * **Justification:** Candidates must securely upload/manage PDF resumes and all users need profile avatars with strict validation, feedback, preview, and deletion.
    * **Implementation:** Supports multiple file types (**PDF documents** via `routes/resumes.ts` up to `10 MB` with magic-byte validation, and **PNG/JPEG/WebP images** via `routes/avatars.ts` up to `5 MB` with `sharp` validation), client-side pre-validation (`utils/resume.ts`, `utils/avatars.ts`), real `0%–100%` `XMLHttpRequest` progress bars (`utils/upload.ts`), private access-controlled storage (`resume_uploads`), inline PDF/avatar previews, and owner/admin deletion with physical disk cleanup.

13. **Remote Authentication with OAuth 2.0 (`IV.3 User Management` — 1 pt)** — *`sbat`, `aboukent`*
    * **Justification:** Allowing 42 Intra SSO streamlines onboarding while maintaining full compatibility with standard JWT sessions.
    * **Implementation:** `OAuth42.java` (`GET /api/auth/oauth/42`, `POST /api/auth/oauth/42`) exchanges 42 Intra authorization codes for user profiles, auto-provisions verified accounts, and issues standard RS256 access + refresh cookies, with environment validation (`GET /api/auth/oauth/42/status` / graceful unconfigured UI guard).

14. **User Activity Analytics & Insights Dashboard (`IV.3 User Management` — 1 pt)** — *`nahilal`, `sbat`, `aboukent`*
    * **Justification:** HR leadership and platform admins need real-time visibility into hiring funnels, AI screening outcomes, account activity, and system-wide audit trails.
    * **Implementation:** Transactional `recordActivity()` populates `AuditLog` and `ActivityEvent`; `GET /api/ats/analytics`, `GET /api/ats/recent-activity`, `GET /api/ats/audit-logs`, and PII-free `GET /api/auth/stats` drive `AdminDashboard.tsx` (KPI cards, daily application bar charts, user/role insights, activity feed) and `AuditLogsView.tsx` (filterable audit table with expandable Before/After JSON diffs).

15. **GDPR Compliance Features (`IV.8 Data & Analytics` — 1 pt)** — *`sbat`, `nahilal`, `himousta`, `aboukent`*
    * **Justification:** Recruiting platforms process personal data and resumes; giving users full transparency, data portability, and right to erasure is essential for legal compliance and user trust.
    * **Implementation:**
      * **Data Export:** `GET /api/auth/me/export` + `POST /api/ats/gdpr/export` return a combined, readable JSON export (excluding sensitive hashes, internal paths, and private HR AI scores), logging a `COMPLETED` `GdprRequest` + `AuditLog` entry and sending an export confirmation email.
      * **Right to Erasure:** Password-verified `DELETE /api/auth/me` (and Admin `DELETE /api/auth/users/{id}`) triggers `DELETE /internal/users/:userId` to delete personal ATS records/resumes/avatars, anonymize historical audit/activity user IDs to `null`, disconnect active sockets, revoke all tokens, and send a deletion confirmation email.
      * **UI & Transparency:** `/dashboard/settings` (`SettingsPanel.tsx`) provides `"Download My Data (JSON)"`, Recent GDPR Requests history (`GET /api/ats/gdpr/requests`), erasure/anonymization disclosures, and links to `/privacy`.

---

## Individual Contributions

### `sbat` (Salah / `@K0UM0RI`) — Technical Lead / Architect & Developer
* **Implemented Components & Modules:**
  * **Auth Service (`src/auth-service/`):** Built the Java 21 / Spring Boot IAM microservice with MongoDB 8, RS256 JWT generation, `HttpOnly` refresh-token rotation, email verification & password reset flows, 42 Intra OAuth 2.0 integration + unconfigured guard, Admin User CRUD, `GET /api/auth/stats`, GDPR account export & emails (`EmailService.java`, `Me.java`), `AtsCleanupService.java`, and comprehensive integration tests (`AuthServiceApplicationTests.java`).
  * **AI Worker (`src/ai-worker/`):** Built the FastAPI PDF extraction & Groq LLM evaluation service, streaming HR assistant, two-phase constrained-decoding job-draft streamer (`jobDraft.py`), queue timeout backpressure (`QUEUE_TIMEOUT_SECONDS`), and unit tests (`test_stream.py`, `test_job_draft.py`).
  * **GDPR & Full-Stack Integration:** Implemented ATS GDPR export/request endpoints (`routes/gdpr.ts`, `test/gdpr.test.ts`), Settings GDPR UI, `AiJobAssistant.tsx` streaming UX, `AvatarProvider`, `useAuth`/refresh token `authFetch`, proxy origin redirect fixes, and multi-container Docker Compose E2E CI (`e2e-ci.yml`).
* **Key Challenges & Solutions:**
  * *Cross-Service Account Deletion Consistency:* Java's `RestClient` defaulted to HTTP/2 upgrade headers incompatible with Express 5, causing intermittent internal cleanup failures. Forced HTTP/1.1 in `AtsCleanupService.java`, added timing-safe `X-Internal-Secret` authentication, and blocked `/internal/` at NGINX.
  * *Shared Volume File Permissions:* `ats-api` (running as `node`, UID 1000) wrote `0o600` resume PDFs that `ai-worker`'s non-root `appuser` could not read. Pinned `ai-worker`'s `appuser` UID/GID to `1000` in its Dockerfile so read-only access worked securely without weakening file permissions.

### `himousta` (Hind Moustaid / `@MoustaidHind`) — Project Manager (PM) & Developer
* **Implemented Components & Modules:**
  * **Infrastructure, Docker & NGINX (`docker-compose.yml`, `src/nginx/`, `Makefile`, `.github/workflows/`):** Architected the 10-service Compose topology with dual isolated networks (`frontend_net`, `backend_net`) and separate PostgreSQL/MongoDB containers; configured NGINX TLS termination, WebSocket/SSE proxying, upload size limits, and `/internal/` blocking; hardened multi-stage non-root Dockerfiles across all 5 custom images; aligned `Makefile` and CI workflows (`auth-ci.yml`, `database-ci.yml`, `frontend-ci.yml`).
  * **Real-Time WebSockets (`src/ats-service/src/websocket/`):** Designed and built the Socket.io server initializer (`index.ts`), RS256 handshake authentication and room isolation (`handlers.ts`), typed event contracts (`types.ts`), event emitters (`events.ts`), `notification:deleted` and deleted-user socket cleanup (`application:deleted`), plus automated WebSocket/workflow tests (`test/websocket.test.ts`, `test/ats-workflows.test.ts`).
  * **Monitoring & Observability (`src/monitoring/`):** Instrumented `ats-api` (`metrics.ts`), `auth-api` (Actuator), and `ai-worker` for Prometheus; authored Prometheus scrape & alert rules (`alert.rules.yml`) and provisioned the Grafana dashboard and Unified Alerting config.
* **Key Challenges & Solutions:**
  * *Multi-Layer Proxy Routing (TLS + WSS + SSE + Uploads):* Standard NGINX buffering broke token-by-token SSE streaming and rejected large resume PDFs. Created dedicated NGINX location blocks with `proxy_buffering off` for AI streams, `Upgrade`/`Connection` headers for `/api/ats/ws` and `/grafana/`, and `11m` `client_max_body_size` for upload routes.
  * *Multi-Tab WebSocket Isolation & Cleanup:* Ensuring deleted users could not keep receiving room broadcasts required tracking user-scoped rooms (`user:<uuid>`) and implementing `cleanupDeletedUserSockets()` to immediately disconnect active sessions and broadcast `application:deleted` to HR rooms.

### `aboukent` (Ayoub Boukentar / `@ayoub-bkr`) — Product Owner (PO) & Developer
* **Implemented Components & Modules:**
  * **Frontend Architecture & SSR (`src/frontend/`):** Initialized the Next.js 16 App Router frontend with React 19, Tailwind CSS v4, SSR data loaders (`serverFetch.ts`), RS256 route guards (`proxy.ts`), SEO metadata, and zero-console-error compliance.
  * **Custom Design System & Responsive UX (`src/frontend/components/ui/`):** Designed the Tailwind v4 color/typography tokens (`globals.css`) and built the **16 reusable UI primitives**; refactored all Applicant, HR, and Admin views to use the design system with responsive mobile drawer navigation and bottom-sheet filter panels.
  * **Role Dashboards & User Flows:** Built Applicant views (`BrowseJobs`, `JobGrid`, `JobCard`, `JobDetails`, `MyApplications`, `ProfileForm`, `ProfilePic`, `ResumeSection` with PDF preview & delete), HR views (`JobPostingsManager`, `KanbanPipeline`, AI assistant UI), Admin views (`AdminDashboard`, `UserManagement`, `AuditLogsView`), `NotificationsCenter`, `SettingsPanel`, live frontend WebSocket updates (`useSocket.tsx`), and legal pages (`/privacy`, `/terms`).
* **Key Challenges & Solutions:**
  * *React 19 Compiler & SSR Hydration Hygiene:* Next.js 16 with `reactCompiler: true` flagged impure state updates, ref accesses, and hydration mismatches on client-dependent modals/dates. Adopted native `<dialog>` elements in `Modal.tsx`, decoupled SSR initial state from WebSocket client hooks, and eliminated all browser console errors and warnings.
  * *Responsive Complex Views (Kanban & Filter Bars):* Dense filter grids and multi-column Kanban pipelines overflowed on mobile viewports. Refactored `FilterBar` into a native bottom sheet on small screens and introduced container-query-aware cards and horizontal snap layouts.

### `nahilal` (Nada Hilal / `@Ayuuuuur`) — Developer
* **Implemented Components & Modules:**
  * **PostgreSQL Database & Prisma 7 (`src/postgres/ats-db/`):** Modeled the complete 15-table, 10-enum ATS relational schema (`schema.prisma`), migrations, seed data (`seed.ts` with 7 Kanban stages and 12 skills), and the canonical schema sync workflow (`prepare-schema.mjs`).
  * **Core ATS REST API (`src/ats-service/src/`):** Built protected Job Postings CRUD (`routes/jobs.ts`), Skills catalog & Job-Skills management (`routes/skills.ts`), Application & Kanban operations with duplicate-apply prevention and optimistic locking (`routes/applications.ts`), PDF resume upload/AI integration & history-aware deletion (`routes/resumes.ts`, `resumeAnalysis.ts`), private profile image storage (`routes/avatars.ts`), Notifications REST API (`routes/notifications.ts`), Advanced Search filters & stable sorting (`searchFilters.ts`), Analytics/Recent Activity & Audit Logs (`routes/analytics.ts`, `routes/auditLogs.ts`, `activity.ts`), AI streaming proxy & rate limiting (`routes/ai.ts`), and internal user cleanup (`routes/internalUsers.ts`, `userCleanup.ts`) with PostgreSQL/Socket.io tests (`test/internalUsers.test.ts`, `test/search.test.ts`).
* **Key Challenges & Solutions:**
  * *Canonical Prisma Schema Across Host & Docker Builds:* Maintaining a single source of truth in `src/postgres/ats-db/prisma/` while building `ats-api` inside Docker without duplicating schema files was solved with Docker Compose `additional_contexts: { ats_schema }` and `scripts/prepare-schema.mjs` auto-syncing before generate/migrate/test.
  * *Concurrent Kanban Moves & Transactional Cleanup:* Simultaneous HR drags on the same application risked overwriting stage transitions, and account deletion needed to preserve recruiting audit integrity. Enforced optimistic locking via `version` checks (`409 VERSION_CONFLICT`) and wrapped `DELETE /internal/users/:userId` in a `RepeatableRead` transaction that deletes personal rows while anonymizing `AuditLog`/`ActivityEvent` user IDs to `null`.

---

## Resources

### Technical References & Documentation

* **Frontend:** [Next.js App Router Documentation](https://nextjs.org/docs/app) · [React 19 & React Compiler](https://react.dev/) · [Tailwind CSS v4](https://tailwindcss.com/docs)
* **Backend Services:** [Spring Boot & Spring Data MongoDB](https://spring.io/projects/spring-boot) · [Express 5 Documentation](https://expressjs.com/) · [Prisma 7 ORM & PostgreSQL Adapter](https://www.prisma.io/docs) · [Socket.io v4 Documentation](https://socket.io/docs/v4/) · [FastAPI Documentation](https://fastapi.tiangolo.com/)
* **Databases & Storage:** [PostgreSQL 18 Documentation](https://www.postgresql.org/docs/18/) · [MongoDB 8 Manual & TTL Indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)
* **Auth, Security & Compliance:** [42 Intra OAuth 2.0 API](https://api.intra.42.fr/apidoc/guides/web_application_flow) · [RFC 7519 — JSON Web Token (JWT)](https://datatracker.ietf.org/doc/html/rfc7519) · [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) · [EU GDPR Official Reference](https://gdpr-info.eu/)
* **Infrastructure & Observability:** [Docker Compose Specification](https://docs.docker.com/compose/) · [NGINX Reverse Proxy & WebSocket Proxying](https://nginx.org/en/docs/) · [Prometheus Documentation](https://prometheus.io/docs/introduction/overview/) · [Grafana Provisioning & Unified Alerting](https://grafana.com/docs/grafana/latest/administration/provisioning/)

### AI Usage Disclosure

In accordance with Chapter I and Chapter VI of the `ft_transcendence` subject, AI coding assistants (GitHub Copilot, Claude / Gemini / ChatGPT) were used selectively as productivity and review aids — never as unreviewed copy-paste replacements:

* **Where AI was used:**
  * *Scoping & Documentation:* Drafting initial checklists, API reference summaries (`docs/backend/`), and verifying compliance against the subject rubric.
  * *Boilerplate & Test Scaffolding:* Generating repetitive TypeScript interfaces, Prisma/Java test fixtures, and unit/integration test cases (`ats-workflows.test.ts`, `gdpr.test.ts`, `AuthServiceApplicationTests.java`, `test_job_draft.py`).
  * *Debugging & Refactoring:* Diagnosing Docker build/permission issues (e.g., `ai-worker` UID 1000 alignment, NGINX SSE buffering), React 19 Compiler lint violations, and HTTP/1.1 `RestClient` compatibility.
  * *LLM Prompt Engineering:* Iterating on structured JSON schemas and system prompts inside `src/ai-worker/prompts.py` and `jobDraft.py`.
* **Verification & Peer Accountability:** Every AI-assisted snippet was manually reviewed, adapted to our architecture, verified by automated CI test suites, and peer-reviewed via GitHub Pull Requests so every team member fully understands and can explain and modify all code they own during evaluation.

---

## Additional Documentation & Evaluation Notes

### Internal Documentation

* [Development Rules & Git Workflow](RULES.md)
* [Backend Architecture Overview](docs/backend/README.md)
* [Auth Service Reference](docs/backend/auth-service.md)
* [Core ATS API Reference](docs/backend/ats-service-api.md)
* [Database & Prisma 7 Reference](docs/backend/database-and-prisma.md)
* [AI Worker & Monitoring Guide](docs/backend/ai-worker-and-monitoring.md)

### Evaluation Notes & Known Limitations

* **Self-Signed TLS Certificate:** Local Docker deployment uses a self-signed certificate generated for `https://localhost`; browsers display a one-time certificate warning on first visit.
* **External Service Credentials:** Live AI evaluation/drafting requires a valid `LLM_API_KEY` (Groq or OpenAI-compatible provider), 42 Intra OAuth requires valid `FT_CLIENT_ID` / `FT_CLIENT_SECRET`, and live email delivery requires SMTP credentials (`MAIL_USERNAME` / `MAIL_PASSWORD`) in `.env`. Without optional credentials, core ATS features continue operating and optional integrations degrade gracefully without crashing.
* **Data Persistence:** `make down` preserves all database and uploaded resume volumes; `make clean` or `make re` wipes volumes for a fresh seeded state.

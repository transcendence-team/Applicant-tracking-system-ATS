# `ft_transcendence` (v21.2) — Remaining Frontend & Backend Completion Checklist (125 / 100 Target)

This document maps **every remaining Frontend, Backend, AI, and DevOps task** required to pass all mandatory baselines (avoiding automatic rejection) and validate **21 module points** (`14 mandatory + 5 max bonus = 19 points` for **125/100**, plus **+2 buffer points**) based on the real `dev` branch implementation.

> **Evaluation Rule (`ft_transcendence` v21.2, Chapter IV p. 11):**
> *"During evaluation: You will be asked to demonstrate each claimed module. Only fully functional and properly implemented modules will be counted toward your final score. Non-functional or incomplete modules = 0 points."*

---

## 0. Current Scoreboard Snapshot (`dev` — post PR #109–#135 & `refactor/ui-components`)

| Category | Module | Points | Backend Status | Frontend Status | Overall |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **IV.1 Web** | Web Frameworks (Next.js + Express/Spring Boot/FastAPI) | **2** (Major) | Done | Done | **READY (2/2)** |
| **IV.7 DevOps** | Backend as Microservices | **2** (Major) | Done | N/A | **READY (2/2)** |
| **IV.1 Web** | Use an ORM (Prisma 7 + Spring Data MongoDB) | **1** (Minor) | Done | N/A | **READY (1/1)** |
| **IV.3 User Mgmt** | Remote Authentication with OAuth 2.0 (42 Intra) | **1** (Minor) | Done (incl. PR #129 unconfigured guard) | Done (incl. PR #129) | **READY (1/1)** |
| **IV.7 DevOps** | Monitoring System (Prometheus + Grafana + Alerts) | **2** (Major) | Done | N/A | **READY (2/2)** |
| **IV.1 Web** | Server-Side Rendering (SSR) | **1** (Minor) | Done (`ATS_API_URL` + `JWT_PUBLIC_KEY`) | Done (PR #80 + PR #81 + PR #128 proxy origin) | **READY (1/1)** |
| **IV.3 User Mgmt** | Advanced Permissions System (RBAC + User CRUD) | **2** (Major) | Done (incl. PR #114 URL validation, PR #118/#120/#121 deletion cleanup) | Done (Admin Users CRUD, HR Jobs/Skills, Kanban Pipeline, Settings, RBAC & role views) | **READY (2/2)** |
| **IV.1 Web** | Complete Notification System | **1** (Minor) | Done (PR #90 + PR #104: CRUD notifications, `isRead` filter, `readCount`, single & bulk read delete) | Done (`NotificationsCenter` with All/Unread `FilterTabs`, read/delete/clear-read, pagination, deep-links, live WS sync, Sidebar badge & toasts; PR #131 staff nav placement) | **READY (1/1)** |
| **IV.1 Web** | Real-Time Features (WebSockets / Socket.io) | **2** (Major) | Done (PR #105 `wasOpen` + PR #117 deleted-user socket cleanup & `application:deleted`) | Done (`useSocket` incl. `application:deleted` & auth-retry reconnect, HR Jobs/Kanban/AI, Notifications Center, Applicant `BrowseJobs`/`JobGrid`/`MyApplications`, Sidebar badge & toasts) | **READY (2/2)** |
| **IV.4 AI** | LLM System Interface | **2** (Major) | Done (PR #90 + PR #115 backpressure + PR #119 `/job-draft/stream` constrained decoding + PR #122 UID fix) | Done (manual HR AI review, deferred job skills & `AiJobAssistant` with auto-fill + live plain-text description streaming, stop & `429` handling) | **READY (2/2)** |
| **IV.1 Web** | Advanced Search (Filters, Sorting, Pagination) | **1** (Minor) | Done (PR #90 + PR #106: `q`, salary overlap, `recommendation`/`NOT_ANALYZED`, `excludeStatus`, sorting, `totalPages`) | Done (`JobFilterBar` / `FilterBar` with PR #130 `24h`/`7d`/`30d` posted-date presets on `BrowseJobs`, HR `JobPostingsManager` & `KanbanPipeline` URL-synced search/filters/sort + shared `Pagination`) | **READY (1/1)** |
| **IV.1 Web** | File Upload & Management System | **1** (Minor) | Done (PR #90 + PR #110 + PR #120 disk purge on deletion + PR #122 `ai-worker` UID 1000) | Done (PR #79 + PR #110 + PR #132 `AvatarProvider` live Topbar sync: PDF & avatar upload/progress/validation/preview/download/delete via `authUploadFile` & `FileUploadButton`) | **READY (1/1)** |
| **IV.1 Web** | Custom-Made Design System (≥10 Components) | **1** (Minor) | N/A | Done (`globals.css` Tailwind v4 `@theme` palette/utilities + 16 reusable UI primitives in `components/ui/` adopted across all dashboard views + responsive layout) | **READY (1/1)** |
| **IV.3 User Mgmt** | User Activity Analytics & Insights Dashboard | **1** (Minor) | Done (PR #90 + PR #109: `/audit-logs`, `/recent-activity`, daily & AI trends, `GET /api/auth/stats`) | Done (PR #109 + `refactor/ui-components`: `AdminDashboard` analytics/charts/activity + `/api/auth/stats` platform insights & `/dashboard/audit` `AuditLogsView`) | **READY (1/1)** |
| **IV.8 GDPR** | GDPR Compliance Features | **1** (Minor) | Done (`GdprRequest` schema + PR #117–#121 erasure/anonymization + PR #133 auth export & emails + PR #134 ATS export & request history) | Done (Privacy Policy `/privacy`, password-confirmed account delete with erasure/anonymization disclosures, `"Download My Data (JSON)"` & Recent GDPR Requests history in `SettingsPanel.tsx` via PR #135) | **READY (1/1)** |
| **TOTAL** | **6 Majors (12 pts) + 9 Minors (9 pts)** | **21 pts** | **20 / 20 Backend pts Done** | **16 / 16 Frontend pts Done** | **21 / 21 Ready** |

---

## Part 1 — Failing Mandatory Non-Module Requirements (Project Rejection Blockers)

Missing **any** item in this section causes an immediate **0 / Project Rejection** during evaluation even if all 20 module points work.

### 1.1 Accessible Privacy Policy & Terms of Service Pages (`III.2`, p. 8) — **DONE**
Subject requirement: *"Must be easily accessible from the application (e.g., footer links), contain relevant and appropriate content for your project, and not be placeholder or empty pages. Missing or inadequate Privacy Policy/Terms of Service pages will result in project rejection."*

* **Backend Tasks:**
  * None required (public Next.js pages served over HTTPS via NGINX `/`).
* **Frontend Tasks:**
  * [x] Created `src/frontend/app/privacy/page.tsx` (**Privacy Policy**, shared `LegalPage.tsx` + `BackButton.tsx`) with ATS-specific content covering account/profile data, uploaded PDF resumes, applications, automated AI analysis (with human-review notice), role-based visibility, essential session cookies (`token` 15 min + `HttpOnly` `refreshToken` 7 days), retention/deletion, security, user rights, and contact.
  * [x] Created `src/frontend/app/terms/page.tsx` (**Terms of Service**) with ATS-specific rules covering acceptance, accounts & roles, acceptable use, user content, HR obligations & non-discrimination, automated AI analysis disclaimer, availability, suspension/termination, limitation of liability, and contact.
  * [x] Verified `src/frontend/proxy.ts` does **not** block unauthenticated access to `/privacy` or `/terms` (`matcher` scopes only `/dashboard/:path*`, `/login/:path*`, `/register/:path*`).
  * [x] Added visible `LegalLinks` (`/terms` and `/privacy`) on `/login`, `/register` (agreement notice), and the authenticated dashboard `Sidebar.tsx`. *(Optional polish: add `LegalLinks` on `/forgot-password` and `/reset-password` if desired.)*

### 1.2 Complete Root `README.md` (`II.1.1` & `VI`, pp. 4–6, 27–29)
`README.md` is currently empty. It must be written in **English** and satisfy every required section:

* **Documentation Tasks (`README.md`):**
  * [ ] **Line 1 (exact required italicized format):**
    `*This project has been created as part of the 42 curriculum by <login1>, <login2>, <login3>, <login4>.*`
  * [ ] **Description:** Clear project name, goal, and overview of key ATS features.
  * [ ] **Instructions:** All prerequisites (Docker, Docker Compose, Make, ports, `.env` variables from `.env.example`, 42 OAuth & Groq API key setup) and step-by-step single-command execution (`make up`).
  * [ ] **Resources & AI Usage Disclosure:** Classic technical references/docs used, **plus an explicit explanation of how AI tools were used** and for which specific tasks/parts of the project.
  * [ ] **Team Information:** Every team member listed on Line 1 with their assigned role(s) (**Product Owner [PO]**, **Project Manager [PM] / Scrum Master**, **Technical Lead / Architect**, **Developers**) and responsibilities.
  * [ ] **Project Management:** How tasks were broken down, meeting cadence, PM tools used (GitHub Issues/PRs, etc.), and communication channels (Discord/Slack).
  * [ ] **Technical Stack:** Frontend, Backend microservices, Databases (PostgreSQL 18 + MongoDB 8), NGINX, Socket.io, Prometheus/Grafana, and **justifications** for major technical choices.
  * [ ] **Database Schema:** Visual diagram (Mermaid ER diagram) + description of MongoDB `users`/`auth_tokens` collections and all 15 PostgreSQL Prisma models, key fields, data types, relationships, and the cross-DB UUID boundary.
  * [ ] **Features List:** Complete list of implemented features, brief functionality description, and **which team member(s) built each feature**.
  * [ ] **Modules:** List of all claimed Major (2 pts) and Minor (1 pt) modules, total point calculation, justification for each choice, implementation summary, and **which team member(s) worked on each module**.
  * [ ] **Individual Contributions:** Detailed breakdown per member, specific components/modules owned, and technical challenges faced + how they were overcome.

### 1.3 Single-Command Startup, Browser Console & Input Validation Hygiene (`III.2` & `III.3`, pp. 8–9)
* **Backend / DevOps Tasks:**
  * [x] Aligned `Makefile` with `ats_db`, `auth_db`, and `src/ats-service` (PR #75) and hardened `auth-ci.yml` + `frontend-ci.yml` with Docker Buildx & Next.js typecheck (PR #76). *(Note: host-executed Prisma targets in `Makefile` still require `ats_db` to be reachable from the host or run inside Docker.)*
  * [x] **ATS Backend Cleanup & Hardening (`refactor/ats-cleanup-and-hardening`):** Removed 10 outdated root `.md` docs, split monolithic route files into `src/ats-service/src/routes/` (`jobs.ts`, `skills.ts`, `resumes.ts`, `applications.ts`, `notifications.ts`, `analytics.ts`), centralized error handling (`src/ats-service/src/middleware/errorHandler.ts`) and shared validation helpers (`src/ats-service/src/utils/validation.ts`), streamed resume uploads to disk, and indexed `ActivityEvent.jobId` with an overflow-safe backfill migration.
  * [x] **Multi-Stage Dockerfile Cleanup & Hardening (PR #108 + PR #122):** Standardized non-root container ownership, BuildKit dependency caches, and TLS key permissions across `nginx`, `frontend`, `auth-api`, `ats-api`, and `ai-worker`, and pinned `ai-worker` `appuser` UID/GID to `1000` (PR #122) so it can read `0o600` resume PDFs written by `ats-api` on `resume_uploads`.
  * [x] **Cross-Service Security & Resilience Hardening (PR #114, #115, #117, #118, #120, #121):** Validated external profile URLs (`linkedinUrl`, `githubUrl`, `portfolioUrl`) on `PATCH /api/auth/me` (PR #114); added `ai-worker` queue timeout backpressure (`QUEUE_TIMEOUT_SECONDS` → `429 AI_WORKER_BUSY` with `Retry-After ≥ 1s`, PR #115); blocked `/internal/` routes from external NGINX ingress (PR #117); wired timing-safe `X-Internal-Secret` (`INTERNAL_API_SECRET`) service-to-service user cleanup over HTTP/1.1 (`AtsCleanupService.java` → `DELETE /internal/users/:userId`, PR #118/#120/#121).
  * [ ] Verify `.env` on evaluation machine contains valid `INTERNAL_API_SECRET`, `LLM_API_KEY`, and `FT_CLIENT_ID` / `FT_CLIENT_SECRET` (and optional `MAIL_USERNAME` / `MAIL_PASSWORD` if demonstrating live verification/reset/GDPR emails).
* **Frontend Tasks:**
  * [ ] Audit every route in **latest stable Google Chrome** with DevTools open: **zero** JavaScript/React hydration errors, **zero** console warnings, and **zero** `console.log` statements (`RULES.md`).
  * [x] Implemented responsive layout across mobile (`375px`), tablet (`768px`), and desktop (`1280px+`) — added native `<dialog>` mobile navigation drawer in `Sidebar.tsx`, responsive bottom-sheet `FilterBar` / `JobFilterBar`, and container-query responsive tables/cards across dashboard pages (`refactor/ui-components`).
  * [ ] Validate all forms on **both** client side and server side with clear human-readable error states.

---

## Part 2 — Partially Implemented Modules (Backend & Frontend Sub-Bullets Needed)

### Module 1: Monitoring System with Prometheus & Grafana (`IV.7 DevOps` — Major: 2 pts) — **READY (2/2)**
*Already done on `dev`:* Prometheus scraping `ats-api` (`/metrics`), `auth-api` (`/actuator/prometheus`), and `ai-worker` (`/metrics`), custom latency buckets, provisioned 10-panel Grafana dashboard behind `https://localhost/grafana/`, Prometheus alerting rules (`src/monitoring/prometheus/alert.rules.yml`), and Grafana Unified Alerting provisioning (`src/monitoring/grafana/provisioning/alerting/alerts.yml`) via PR #74.

* **Backend / DevOps Tasks:**
  * [x] Create Prometheus alerting rules file `src/monitoring/prometheus/alert.rules.yml` and register it under `rule_files:` in `src/monitoring/prometheus/prometheus.yml` (mounted read-only in `docker-compose.yml`), plus Grafana Unified Alerting provisioning in `src/monitoring/grafana/provisioning/alerting/alerts.yml`.
  * [x] Define meaningful alert rules (`ServiceDown`, `HighHttp5xxRate`, `HighApiLatencyP95`, `AiWorkerEvaluationFailures`).
* **Frontend Tasks:**
  * [ ] *(Optional convenience)* Add an external `"System Monitoring (Grafana)"` link to `/grafana/` visible only to `ROLE_ADMIN`.

---

### Module 2: Real-Time Features Using WebSockets (`IV.1 Web` — Major: 2 pts) — **READY (2/2)**
*Already done on `dev` (PR #77, #105, #117, #120):* Full backend Socket.io server (`/api/ats/ws`), RS256 handshake auth, room isolation (`user:<uuid>`, `role:hr`, `job:<id>`), graceful shutdown, NGINX WSS upgrade, `notification:deleted` typed event/emitter/tests (PR #77), `wasOpen` job visibility transition broadcasts (PR #105), and deleted-user socket disconnect + `application:deleted` broadcasts wired into account deletion cleanup (PR #117 + PR #120).

* **Backend Tasks:**
  * [x] Backend WebSocket infrastructure is complete, including `wasOpen` handling in `src/ats-service/src/routes/jobs.ts` and `src/ats-service/src/websocket/events.ts` (PR #105), plus `cleanupDeletedUserSockets()` and `application:deleted` events with tests in `test/websocket.test.ts` and `test/internalUsers.test.ts` (PR #117 + PR #120).
* **Frontend Tasks (`Real-time updates across clients`):**
  * [x] Installed `socket.io-client` in `src/frontend/package.json`.
  * [x] Created shared `SocketProvider` / `useSocket` (`src/frontend/hooks/useSocket.tsx`) connecting to `/api/ats/ws` with dynamic JWT handshake auth, automatic `refreshAccessToken()` recovery on `UNAUTHORIZED`, reconnect unread sync, and cleaned toast timers.
  * [x] Subscribed HR/Admin Kanban views to job pipeline rooms (`subscribeJob` / `unsubscribeJob`) on `/dashboard/applications?jobId=...`.
  * [x] Reflected live events in HR/Admin views and Notifications Center without reload: `job:created`/`updated`/`deleted` (`JobPostingsManager.tsx`), `application:created`/`moved`/`withdrawn` & `ai:analysis_started`/`ready`/`failed` (`KanbanPipeline.tsx`), and `notification:new`/`read`/`deleted` (`NotificationsCenter.tsx`, Sidebar live unread badge & toast alerts).
  * [x] Wired live WebSocket updates into **Applicant views** (`BrowseJobs.tsx` + `JobGrid.tsx` for `job:created`/`updated`/`deleted` with live modal sync, and `MyApplications.tsx` for `application:created`/`moved`/`withdrawn`) so multi-role real-time updates work across both HR and Applicant browser tabs (PR #105).

---

### Module 3: Advanced Permissions System (`IV.3 User Management` — Major: 2 pts) — **READY (2/2)**
*Already done on `dev`:* Backend Admin User CRUD (`GET /api/auth/users`, `GET/PATCH/DELETE /api/auth/users/{id}`, `POST /api/auth/create-user`), self-service `/api/auth/me`, and strict RBAC enforcement across `auth-api` and `ats-api`.

* **Backend Tasks:**
  * [x] Backend RBAC & User CRUD endpoints are complete, including external profile URL validation on `PATCH /api/auth/me` (PR #114) and atomic cross-service ATS cleanup + refresh/verification token revocation on `DELETE /api/auth/me` and `DELETE /api/auth/users/{id}` (PR #118, #120, #121).
* **Frontend Tasks (Rubric Sub-Bullets: `View, edit, delete users (CRUD)`, `Roles management`, `Different views and actions based on user role`):**
  * [x] **Role Context & RBAC Route Guards (PR #80, PR #81 & `feature/front-admin`):** Extended `UserContext` (`src/frontend/utils/UserContext.tsx`) with `id`, `role`, `active`, and `department`, unified `useAuth`/`apiFetch` over `UserContext`/`authFetch` (with refresh-token rotation), and enforced RS256 role-based route guards in `src/frontend/proxy.ts` (`src/frontend/utils/roles.ts`, `src/frontend/utils/jwt.ts`) and Server Components (`getServerSession`, `requireServerRole`).
  * [x] **Role-Aware Navigation & Dashboard Dispatch (PR #81, PR #131 & `refactor/ui-components`):** `Sidebar.tsx` renders distinct menus for `ROLE_APPLICANT`, `ROLE_HR`, and `ROLE_ADMIN` (with `HR View` section for Admin including `Job postings`, `Applications`, `Notifications`, and mobile `<dialog>` drawer), dispatches `/dashboard` to `ApplicantDashboard`, `JobPostingsManager` (HR), or `AdminDashboard` (Admin), and adapts `/dashboard/profile` (`ProfileForm.tsx`) for applicants vs staff.
  * [x] **Admin User & Role Management Page (`/dashboard/users` — `ROLE_ADMIN` only):** Implemented in `UserManagement.tsx` — lists users (`GET /api/auth/users`) with search/role/active filters, Create modal (`POST /api/auth/create-user`), Edit modal (`PATCH /api/auth/users/{id}` with self-lockout guard on role/active), and Delete confirmation (`DELETE /api/auth/users/{id}`).
  * [x] **HR & Admin Job Management Page (`/dashboard/jobs` — `ROLE_HR` & `ROLE_ADMIN`):** Implemented in `JobPostingsManager.tsx` — lists `DRAFT`/`OPEN`/`CLOSED`/`ARCHIVED` jobs with `workArrangement` and all 5 `EmploymentType`s, Create/Edit/Publish/Close/Archive/Delete (with archive fallback on `409 JOB_HAS_APPLICATIONS`), and Job Skills catalog/create/attach/remove (`GET/POST /api/ats/skills`, `GET/POST/DELETE /api/ats/jobs/:id/skills`).
  * [x] **HR & Admin Kanban Pipeline Page (`/dashboard/applications` — `ROLE_HR` & `ROLE_ADMIN`):** Implemented in `KanbanPipeline.tsx` — 6-column drag-and-drop + dropdown Kanban board (`Applied → Screening → Interview → Offer → Hired → Rejected`) with optimistic locking (`version` + `409 VERSION_CONFLICT` recovery), job/AI/search filters, and application detail drawer (candidate profile, cover letter, resume PDF view/download, status history with HR notes, and manual AI review).
  * [x] **Admin Audit Logs Page (`/dashboard/audit` — `ROLE_ADMIN` only, PR #109):** Implemented in `AuditLogsView.tsx` — paginated/filterable audit trail from `GET /api/ats/audit-logs` with debounced & client-validated filters (`entityType` select, `action`, `userId` UUID check, `dateFrom`/`dateTo` range check), expandable Before/After JSON diffs, Clear filters, and URL-synced pagination.
  * **Applicant Views (`ROLE_APPLICANT`) & Shared Account Pages:**
    * [x] `/dashboard/myapplications`: Lists applicant's submitted applications (`GET /api/ats/applications`), status progress (`AppProgress`), `All`/`In progress`/`Approved`/`Rejected`/`Withdrawn` tabs, and `"Withdraw"` action (`POST /api/ats/applications/:id/withdraw`), guarded by `requireServerRole(["ROLE_APPLICANT"])`.
    * [x] `/dashboard/profile`: Shared across all roles (`app/dashboard/profile/page.tsx`) — view & edit role-appropriate profile fields (`PATCH /api/auth/me` via `ProfileForm.tsx`), profile photo upload/delete (`ProfilePic.tsx`), applicant-only resume upload/inline PDF preview/download/delete (`ResumeSection.tsx`), and `"Verify email"` trigger in `Topbar.tsx` (`POST /api/auth/send-verification`).
    * [x] `/dashboard/settings` (`SettingsPanel.tsx`): Change email (`PATCH /api/auth/me` with automatic verification email), change password (`POST /api/auth/change-password` revoking old refresh tokens and reissuing a fresh session refresh cookie), delete own account (`DELETE /api/auth/me` with password confirmation modal), and `INVALID_CREDENTIALS` `401` handling in `authFetch`. *(Follow-up Issue #107: add resend-verification button in Settings.)*

---

### Module 4: Complete LLM System Interface (`IV.4 Artificial Intelligence` — Major: 2 pts) — **READY (2/2)**
Subject p. 15 requires **all three** sub-bullets:
1. *Generate text and/or images based on user input.*
2. *Handle streaming responses properly.*
3. *Implement error handling and rate limiting.*

* **Backend Tasks:**
  * [x] **Skills Catalog & Manual HR AI Application Review (PR #82 + PR #90):** Added `GET/POST /api/ats/skills` (with case-insensitive duplicate protection) and `GET/POST/PATCH/DELETE /api/ats/jobs/:id/skills` in `src/ats-service/src/routes/skills.ts`; switched AI application evaluation to manual staff-only `POST /api/ats/applications/:id/analyze` and `POST /api/ats/applications/:id/reanalyze` (with `FOR UPDATE` concurrency guards returning `409 ANALYSIS_IN_PROGRESS` / `409 ALREADY_ANALYZED`, no auto-AI spam on applicant apply, and requesting-HR activity/notification tracking).
  * [x] **Streaming & Constrained-Decoding User-Input LLM Endpoints (PR #90, PR #115, PR #119 — `ai-worker` + `ats-api` + `nginx`):**
    * In `src/ai-worker/main.py`, `jobDraft.py`, `aiEvaluation.py` & `prompts.py`: added `POST /generate/stream` (`AsyncOpenAI(..., stream=True)`, `HR_ASSISTANT_SYSTEM_PROMPT`), two-phase `POST /generate/job-draft/stream` (Phase 1 Pydantic constrained decoding `JobDraftFields` with JSON-mode fallback for nullable form fields & skills; Phase 2 plain-text SSE description streaming omitting duplicate header metadata & Markdown), `stream_semaphore` + `QUEUE_TIMEOUT_SECONDS` backpressure (`429 AI_WORKER_BUSY` with `Retry-After ≥ 1s`, PR #115), fallback logging, and unit tests (`test_stream.py`, `test_job_draft.py`).
    * In `src/ats-service/src/routes/ai.ts` & `src/nginx/nginx.conf`: exposed staff-only (`ROLE_HR` / `ROLE_ADMIN`) `POST /api/ats/ai/stream` and `POST /api/ats/ai/job-draft/stream` (with input sanitization, client-disconnect abort handling, mid-stream SSE error fallback, `X-Accel-Buffering: no`, NGINX `location ~ ^/api/ats/ai/(stream|job-draft/stream)$` with `proxy_buffering off;`, and integration tests in `ats-workflows.test.ts`).
  * [x] **Rate Limiting (PR #90 + PR #119 — `ats-api`):** Added per-user (JWT `sub`) `aiRateLimit()` shared across `POST /api/ats/ai/stream` & `POST /api/ats/ai/job-draft/stream`, plus `POST /api/ats/applications/:id/analyze` and `POST /api/ats/applications/:id/reanalyze` returning `429 RATE_LIMIT_EXCEEDED` with `Retry-After`.
* **Frontend Tasks:**
  * [x] Displayed structured AI Resume Evaluation (`matchScore`, `recommendation`, `summary`, `skillMatches` badges, `"Run AI analysis"` calling `POST /api/ats/applications/:id/analyze`, `"Retry AI analysis"` / `"Re-analyze"` calling `POST /api/ats/applications/:id/reanalyze`, and deleted-resume guard) on HR Kanban cards and detail drawer (`KanbanPipeline.tsx`).
  * [x] Added required/preferred skills selector + create-skill input to the HR Create/Edit Job modal (`JobPostingsManager.tsx`).
  * [x] Built **Interactive AI Job Assistant (`AiJobAssistant.tsx` in `JobPostingsManager.tsx` header, PR #119, replacing `AiDescriptionAssistant.tsx` from PR #105)** calling `POST /api/ats/ai/job-draft/stream`: hovering header button opening a compact prompt window, constrained-decoding auto-fill/update of job fields & best-effort skills (preserving defaults/untouched fields on `null`), **live token-by-token plain-text SSE description streaming** directly into the Description textarea, stop/abort mid-stream (`AbortController` + reader cancel cleanup), and clear error / `429 RATE_LIMIT_EXCEEDED` (`Retry-After`) banners.

---

### Module 5: File Upload & Management System (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 13 requires **all six** sub-bullets:
1. *Support multiple file types (images, documents, etc.).*
2. *Client-side and server-side validation (type, size, format).*
3. *Secure file storage with proper access control.*
4. *File preview functionality where applicable.*
5. *Progress indicators for uploads.*
6. *Ability to delete uploaded files.*

* **Backend Tasks:**
  * [x] **NGINX Upload Gateway, Volume Permissions & Disk-Streamed Uploads (`dev` + `refactor/ats-cleanup-and-hardening` + PR #122):** Aligned `11m` `client_max_body_size` and proxy headers for `/api/ats/resumes` and `/api/ats/avatars` in `src/nginx/nginx.conf`, pinned `ai-worker` `appuser` UID/GID to `1000` (PR #122) to match `ats-api`'s `node` user on `resume_uploads`, and switched `POST /api/ats/resumes` in `src/ats-service/src/routes/resumes.ts` to stream PDF uploads directly to disk with magic-byte (`%PDF-` / `%%EOF`) validation instead of buffering in memory.
  * [x] **Delete Uploaded Files (PR #90 + PR #120):** Added `DELETE /api/ats/resumes/:id` in `src/ats-service/src/routes/resumes.ts` (owner or `ROLE_ADMIN`), unlinking the PDF from `/resume-uploads`, detaching `resumeId` from applications & analyses, removing `resume_extractions`, and filtering `deletedAt: null` across `GET /api/ats/resumes`, downloads, and applications; plus automatic disk purge of all user resume PDFs (including soft-deleted) and avatars on account deletion via `userCleanup.ts` (PR #120).
  * [x] **Multiple File Types Support — Images + Documents (PR #90 + PR #110):** Added `POST / GET / DELETE /api/ats/avatars` (plus staff/self `GET /api/ats/avatars/:userId`) in `src/ats-service/src/routes/avatars.ts` with PNG/JPEG/WebP magic-byte + streaming `sharp` validation (max 5 MiB, `private, no-store`, `nosniff`, atomic writes to `RESUME_UPLOAD_DIR/avatars`), returning `204 No Content` on missing `GET` avatars to avoid `404` browser console noise.
* **Frontend Tasks:**
  * [x] **PDF Resume Upload & Apply Flow (`dev` — PR #79):** Wired `"Apply"` modal in `JobDetails.tsx` (attached skills, resume selector/uploader, cover letter, `POST /api/ats/applications`) and PDF upload/download in `ResumeSection.tsx` on `/dashboard/profile`.
  * [x] **Client-Side Validation (`dev` — PR #79):** Added `validateResumeFile()` in `src/frontend/utils/resume.ts` (`.pdf`, `application/pdf`, non-empty, max `10 MB`) with immediate inline feedback before upload starts.
  * [x] **Upload Progress Bar (`dev` — PR #79):** Implemented real `0%–100%` upload progress via `XMLHttpRequest` (`xhr.upload.onprogress`) in `utils/resume.ts`, `ResumeSection.tsx`, and `JobDetails.tsx`.
  * [x] **HR Resume PDF View & Download (`feature/front-admin`):** Added authenticated PDF preview (new tab) and download (`openOrDownloadResume` via `authFetch`) in `KanbanPipeline.tsx`.
  * [x] **Profile Avatar & Applicant Resume Preview/Delete UI (PR #110 & PR #132):** Wired `ProfilePic.tsx` + `Topbar.tsx` + `AvatarProvider` (`useAvatar.tsx` for live cross-component Topbar sync without reload) + `utils/avatars.ts` (PNG/JPEG/WebP 5 MB client validation, progress bar, preview, delete confirmation) and `ResumeSection.tsx` (inline PDF preview modal with Open in new tab / Download + confirmation modal calling `DELETE /api/ats/resumes/:id`), backed by shared `utils/upload.ts` (`authUploadFile`) and `FileUploadButton.tsx`.

---

### Module 6: Complete Notification System (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 12: *"A complete notification system for **all creation, update, and deletion actions**."*

* **Backend Tasks:**
  * [x] Added `notification:deleted` typed WebSocket event, `emitNotificationDeleted` emitter, and multi-tab test (PR #77).
  * [x] Expanded `NotificationType` in `src/postgres/ats-db/prisma/schema.prisma` (migration `20261214000100_notification_actions`, PR #90) with `JOB_CREATED`, `JOB_UPDATED`, `JOB_DELETED`, `RESUME_UPLOADED`, `RESUME_DELETED`, and `APPLICATION_WITHDRAWN`.
  * [x] Persisted & emitted real-time notifications via `publishNotifications()` across `jobs.ts` (create/update/delete), `resumes.ts` (upload/delete), `applications.ts` (create/move/withdraw), and `resumeAnalysis.ts` (AI ready) (PR #90).
  * [x] Added `DELETE /api/ats/notifications/:id`, `DELETE /api/ats/notifications/read` (bulk clear read), `totalPages`, `isRead` query filter (`400 VALIDATION_FAILED` on invalid input), and `readCount` on `GET /api/ats/notifications` in `src/ats-service/src/routes/notifications.ts` with integration tests in `ats-workflows.test.ts` (PR #90 + PR #104).
* **Frontend Tasks:**
  * [x] Replaced hardcoded `count: 11` in `Sidebar.tsx` with live `unreadCount` synced across `notification:new`, `notification:read`, and `notification:deleted`, plus real-time 5-second toast popups and full 11-value `NotificationType` typing in `useSocket.tsx`.
  * [x] Replaced the stub in `src/frontend/app/dashboard/notifications/page.tsx` with `NotificationsCenter.tsx` (PR #104):
    * All / Unread filter tabs (`?isRead=false`), `"Mark read"`, `"Mark all as read"`, `"Delete"` / `"Clear read"` buttons (backed by `readCount`), pagination, and live WebSocket updates.
    * Deep-link navigation to `/dashboard/applications?applicationId=...`, `/dashboard/myapplications?applicationId=...` (with smooth scroll + highlight ring in `MyApplications.tsx`), `/dashboard/jobs`, and `/dashboard/profile`.

---

### Module 7: Advanced Search (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 13: *"Implement advanced search functionality with **filters, sorting, and pagination**."*

* **Backend Tasks:**
  * [x] **Base Search Filters (`dev`):** Added `skillId`, `location` (case-insensitive substring), `employmentType`, `status`, `dateFrom`, and `dateTo` filters to both `GET /api/ats/jobs` and `GET /api/ats/applications` (plus `jobId` & `statusId` on applications) with pagination (`page`, `limit`, `total`).
  * [x] **Advanced Search & Stable Sorting (PR #90 + PR #106 — `searchFilters.ts`, `routes/jobs.ts`, `routes/applications.ts`):** Added deterministic `sortBy` + `order` sorting (with `nulls: 'last'` on nullable job columns `salaryMin`/`salaryMax`/`deadline`), keyword search (`q`), `workArrangement`, salary range overlap (`salaryMin`/`salaryMax`), staff-only latest-AI `recommendation` (including `NOT_ANALYZED` covering unanalyzed/`PENDING`/`FAILED` rows) & `excludeStatus` filters inside `RepeatableRead`, and `totalPages` across paginated ATS list endpoints (with unit tests in `test/search.test.ts`).
* **Frontend Tasks:**
  * [x] Upgraded `BrowseJobs.tsx`, HR `JobPostingsManager.tsx`, and `KanbanPipeline.tsx` (PR #106, PR #130 & `refactor/ui-components`) with shared `JobFilterBar.tsx` / `FilterBar.tsx` to query the backend with URL-synced **keyword search**, **multi-criteria filters** (location, employment type, work arrangement, salary min/max, `24h`/`7d`/`30d` posted-date presets on Browse Jobs, date range on HR Postings & Kanban, status, AI rating, with client-side sanitization/range validation and Reset buttons), **Sort By / Order selectors**, silent WebSocket refreshes, and a reusable `components/ui/Pagination.tsx` control (`Previous`, page numbers with ellipsis, `Next`, total count).

---

## Part 3 — Additional Scoped Minor Modules (4 / 4 Ready)

### Module 8: Server-Side Rendering — SSR (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 12: *"Server-Side Rendering (SSR) for improved performance and SEO."*

* **Backend / Infra Tasks:**
  * [x] Added `ATS_API_URL=http://ats-api:3000`, `AUTH_API_URL`, and `JWT_PUBLIC_KEY` to `frontend` in `docker-compose.yml` and `.env.example` (PR #75 & PR #80) for internal Next.js server-to-server fetches and server-side RS256 verification.
* **Frontend Tasks:**
  * [x] **Authenticated Dashboard SSR & SEO Metadata (PR #80 & PR #81):** Implemented server-side data fetching (`src/frontend/utils/serverFetch.ts`: `getServerCurrentUser`, `getServerSession`, `requireServerRole`, `getServerJobs`, `getServerApplications`, `getServerResumes`) and RS256 session verification (`src/frontend/utils/jwt.ts`, `src/frontend/proxy.ts`, `/session/clear`) across `dashboard/layout.tsx`, `dashboard/page.tsx` (`ApplicantDashboard` / `HrDashboard`), `myapplications/page.tsx`, and `profile/page.tsx`, with route-level `metadata` / dynamic `generateMetadata` and `title.template` in `app/layout.tsx`.
  * [ ] *(Optional enhancement)* Add a public unauthenticated SSR Job Board at `/` (currently redirects to `/login`) if guest browsing/SEO is desired.

---

### Module 9: Custom-Made Design System (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 12: *"Custom-made design system with reusable components, including a proper color palette, typography, and icons (**minimum: 10 reusable components**)."*

* **Backend Tasks:**
  * None.
* **Frontend Tasks:**
  * [x] Defined design tokens and shared action utilities in `src/frontend/app/globals.css` (Tailwind v4 `@theme` color palette `--color-primary`, `--color-primary-hover`, `--color-primary-light`, `--color-primary-dark`, `--color-background`, `--color-foreground`, Poppins `--font-sans`, `@utility primary-action` / `secondary-action`, and consistent focus outlines).
  * [x] Built **16 reusable, typed UI components** under `src/frontend/components/ui/` (plus shared dashboard wrappers `JobFilterBar.tsx`, `JobTags.tsx`, `PageHeader.tsx`) and refactored all dashboard views to use them (`refactor/ui-components`):
    1. `Avatar` (uploaded image with initials fallback, `sm`/`lg` sizes)
    2. `Badge` & `CountBadge` (semantic tones: `primary`, `outline`, `neutral`, `success`, `warning`, `danger`)
    3. `Button` & `buttonStyles` (variants: `primary`, `secondary`, `outline`, `danger`, `dangerOutline`, `dangerLink`; sizes `xs`/`sm`/`md`/`lg`)
    4. `ConfirmDialog` (accessible destructive confirmation modal with busy locking & error state)
    5. `EmptyState` (bordered & inline zero-data states)
    6. `FeedbackMessage` (`error`/`success`/`info` ARIA `alert`/`status` banners with optional dismiss)
    7. `FileUploadButton` (accessible file picker trigger with uploading/disabled states)
    8. `FilterBar` & `FilterField` (collapsible desktop grid / native mobile bottom-sheet filter panel with inline SVG chevron)
    9. `FilterTabs` (accessible `aria-pressed` segmented filter buttons with responsive row balancing)
    10. `Input` (auto-linked `useId()` label, `compact` & full modes, `sr-only` option)
    11. `Modal` (native `<dialog>` supporting `default`, `drawer`, `wide`, `confirm`, `sheet` variants, `Escape`/backdrop handling & `locked` state)
    12. `Pagination` (regular & `compact` modes with ellipsis page switcher)
    13. `ProgressBar` (ARIA `progressbar` for file upload `%` and AI match scores)
    14. `SectionCard` (standardized card container with optional header action & `danger` variant)
    15. `Select` (styled accessible dropdown with options & placeholder)
    16. `Textarea` (auto-linked `useId()` label, `compact` & full modes, ref forwarding)

---

### Module 10: User Activity Analytics & Insights Dashboard (`IV.3 User Management` — Minor: 1 pt) — **READY (1/1)**
Subject p. 14: *"User activity analytics and insights dashboard."*

* **Backend Tasks:**
  * [x] **Activity & Audit Logging (`dev` + PR #90):** `recordActivity()` in `src/ats-service/src/activity.ts` writes transactional `AuditLog` + `ActivityEvent` rows on job CRUD, job skill changes, skill creation, resume upload/delete, application create/move/withdraw, and `AI_ANALYSIS_COMPLETED`.
  * [x] **Core ATS Analytics & Job-Scoped Trends (`dev` + PR #82 + PR #90):** Exposed `GET /api/ats/analytics` (`ROLE_HR` / `ROLE_ADMIN`, optional `?jobId=`) in `src/ats-service/src/routes/analytics.ts` returning `totalJobs`, `totalApplications`, `activeApplications`, `terminalApplications`, Kanban `pipeline`, `applicationsByJob`, `activity` counts, `dailyApplications`, latest AI `recommendations` distribution, and top-20 `recentActivity`.
  * [x] **Audit Logs & Staff Recent Activity Endpoints (PR #90):** Exposed `GET /api/ats/audit-logs` (`ROLE_ADMIN`, paginated + filterable by `entityType`/`action`/`userId`/date range) in `src/ats-service/src/routes/auditLogs.ts` and `GET /api/ats/recent-activity` (`ROLE_HR`/`ROLE_ADMIN`, safe public fields) in `src/ats-service/src/routes/analytics.ts`.
  * [x] **Staff User Analytics Endpoint (`GET /api/auth/stats` — PR #109):** Exposed `GET /api/auth/stats` (`ROLE_HR` / `ROLE_ADMIN`) in `src/auth-service/src/api/UserStats.java` using direct MongoDB `countBy...` queries (zero PII) returning `total`, `active`, `disabled`, `emailVerified`, `emailUnverified`, `activeLast7d`, `activeLast30d`, `neverLoggedIn`, `newLast7d`, `newLast30d`, and `byRole` counts with integration tests in `AuthServiceApplicationTests.java`.
* **Frontend Tasks:**
  * [x] **Admin Analytics Dashboard + Audit Logs (PR #109 & `refactor/ui-components`):** Wired `AdminDashboard.tsx` (`/dashboard` for `ROLE_ADMIN`) to `GET /api/ats/analytics`, `GET /api/ats/recent-activity`, and `GET /api/auth/stats` (4 recruiting KPI cards, PII-free platform account verification/signup/login & role breakdown cards, `7d`/`30d`/`All` daily applications bar chart, and recent recruiting activity feed with `/dashboard/users` link), and wired `/dashboard/audit` (`AuditLogsView.tsx`) to `GET /api/ats/audit-logs` with `FilterBar` debounced & validated filters, expandable Before/After JSON diffs, and pagination.

---

### Module 11: GDPR Compliance Features (`IV.8` — Minor: 1 pt) — **READY (1/1)**
Subject requirement: *"Allow users to request their personal data (downloadable in a readable format), support data deletion / right to be forgotten with cascade cleanup & anonymization, maintain GDPR request tracking, and send confirmation notifications/emails."*

* **Backend Tasks:**
  * [x] **GDPR Schema Foundation (`dev`):** Defined `GdprRequest` model (`EXPORT`, `DELETE` via `GdprRequestType`; `PENDING`, `PROCESSING`, `COMPLETED`, `REJECTED` via `GdprRequestStatus`) in `src/postgres/ats-db/prisma/schema.prisma`.
  * [x] **Right to Erasure — Cross-Service Account Deletion, Anonymization & File Purge (PR #117, #118, #120, #121):**
    * `auth-api`: `DELETE /api/auth/me` (password-verified) and `DELETE /api/auth/users/{id}` call `AtsCleanupService.purgeUserData()` (HTTP/1.1 `RestClient` with `X-Internal-Secret`) before deleting the `users` document and revoking all `auth_tokens`.
    * `ats-api` & `nginx`: Blocked `/internal/` externally in `src/nginx/nginx.conf`; `DELETE /internal/users/:userId` (`internalUsers.ts` + `userCleanup.ts`) runs inside a `RepeatableRead` transaction to delete the user's `applications`, `resumes` (including soft-deleted), `notifications`, `jobRecruiters`, and `gdprRequests`, anonymize `assignedBy`, `changedBy`, `auditLog.userId`, and `activityEvent.userId` to `null` (preserving jobs & audit trail), disconnect active WebSockets + broadcast `application:deleted`, and unlink all resume PDFs & avatar files from `RESUME_UPLOAD_DIR` (covered by `internalUsers.test.ts` & `AuthServiceApplicationTests.java`).
  * [x] **Personal Data Export Endpoint (PR #134 — `POST /api/ats/gdpr/export`):** Implemented in `src/ats-service/src/routes/gdpr.ts` returning the authenticated user's personal ATS data (applications, cover letters, resume metadata, notifications, and `GdprRequest` history — excluding private HR AI analyses and internal `storagePath`) in a clean downloadable JSON format with `Cache-Control: private, no-store`, recording a `COMPLETED` `GdprRequest` (`requestType: EXPORT`) + `AuditLog` (`gdpr.export`) entry.
  * [x] **GDPR Request History Endpoint (PR #134 — `GET /api/ats/gdpr/requests`):** Implemented self-only paginated GDPR request history in `src/ats-service/src/routes/gdpr.ts`.
  * [x] **Confirmation Emails & Auth Account Export (PR #133 — `EmailService.java`, `Me.java`, `AccountManagement.java`):** Wired GDPR confirmation emails on account deletion and data export (gracefully skipped when SMTP is unconfigured), and exposed `GET /api/auth/me/export` (excluding `passwordHash` / `auth_tokens`).
  * [x] **Automated Tests (PR #133 & PR #134):** Added integration tests in `src/ats-service/test/gdpr.test.ts` and `src/auth-service/test/AuthServiceApplicationTests.java` covering data export authorization (self-only), JSON payload completeness/privacy, `GdprRequest` persistence, and deletion/export confirmation emails.
* **Frontend Tasks:**
  * [x] **Accessible Privacy Policy & Self-Service Account Deletion (`dev`):** Published ATS-specific `/privacy` page and password-confirmed account deletion modal in `/dashboard/settings` (`SettingsPanel.tsx`).
  * [x] **Data Privacy & Export Section in `/dashboard/settings` (PR #135 & `refactor/ui-components` — `SettingsPanel.tsx`):** Added `"Download My Data (JSON)"` button exporting combined profile + ATS records as a readable `.json` file, Recent GDPR Requests status/history list with retry, Privacy Policy link, and clear disclosures explaining what account deletion erases vs. anonymizes.

---

## Part 4 — Optional Fast Extra Buffer Modules (+1 to +2 Extra Points Insurance)

If the team wants **22–23 points** so even an unexpected Major module deduction during peer defense still lands **125 / 100**:

1. **Support for Additional Browsers (`IV.2` — Minor: 1 pt):** Test and verify every feature in **Chrome + Firefox + Edge/Safari** (0 console errors, consistent layout), fix any CSS/file-preview quirks, and document supported browsers & any limitations in `README.md`.
2. **Two-Factor Authentication — 2FA (`IV.3` — Minor: 1 pt):** Reuse `TokenService` + `EmailService` (or TOTP QR codes) to add an opt-in 2FA toggle in `/dashboard/settings` requiring a 6-digit verification code at login when enabled.

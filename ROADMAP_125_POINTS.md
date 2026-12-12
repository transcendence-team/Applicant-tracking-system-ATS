# `ft_transcendence` (v21.2) — Remaining Frontend & Backend Completion Checklist (125 / 100 Target)

This document maps **every remaining Frontend, Backend, AI, and DevOps task** required to pass all mandatory baselines (avoiding automatic rejection) and validate **20 module points** (`14 mandatory + 5 max bonus = 19 points` for **125/100**, plus **+1 buffer point**) based on the real `dev` branch implementation.

> **Evaluation Rule (`ft_transcendence` v21.2, Chapter IV p. 11):**
> *"During evaluation: You will be asked to demonstrate each claimed module. Only fully functional and properly implemented modules will be counted toward your final score. Non-functional or incomplete modules = 0 points."*

---

## 0. Current Scoreboard Snapshot (`dev` + `refactor/ats-cleanup-and-hardening`)

| Category | Module | Points | Backend Status | Frontend Status | Overall |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **IV.1 Web** | Web Frameworks (Next.js + Express/Spring Boot/FastAPI) | **2** (Major) | Done | Done | **READY (2/2)** |
| **IV.7 DevOps** | Backend as Microservices | **2** (Major) | Done | N/A | **READY (2/2)** |
| **IV.1 Web** | Use an ORM (Prisma 7 + Spring Data MongoDB) | **1** (Minor) | Done | N/A | **READY (1/1)** |
| **IV.3 User Mgmt** | Remote Authentication with OAuth 2.0 (42 Intra) | **1** (Minor) | Done | Done | **READY (1/1)** |
| **IV.7 DevOps** | Monitoring System (Prometheus + Grafana + Alerts) | **2** (Major) | Done | N/A | **READY (2/2)** |
| **IV.1 Web** | Server-Side Rendering (SSR) | **1** (Minor) | Done (`ATS_API_URL` + `JWT_PUBLIC_KEY`) | Done (PR #80 + PR #81) | **READY (1/1)** |
| **IV.1 Web** | Real-Time Features (WebSockets / Socket.io) | **2** (Major) | Done | Missing | **NEEDS WORK (0/2)** |
| **IV.3 User Mgmt** | Advanced Permissions System (RBAC + User CRUD) | **2** (Major) | Done | Partial (RBAC routing, Sidebar, Profile & Applicant views done; HR/Admin stubs) | **NEEDS WORK (0/2)** |
| **IV.4 AI** | LLM System Interface | **2** (Major) | Partial (guarded async reanalysis + job skills) | Missing | **NEEDS WORK (0/2)** |
| **IV.1 Web** | File Upload & Management System | **1** (Minor) | Partial (disk-streamed PDF + validation done; delete & avatars pending) | Partial (PDF + progress + validation) | **NEEDS WORK (0/1)** |
| **IV.1 Web** | Complete Notification System | **1** (Minor) | Partial | Stub only | **NEEDS WORK (0/1)** |
| **IV.1 Web** | Advanced Search (Filters, Sorting, Pagination) | **1** (Minor) | Partial (filters + pagination; sorting & `q` pending) | Partial | **NEEDS WORK (0/1)** |
| **IV.1 Web** | Custom-Made Design System (≥10 Components) | **1** (Minor) | N/A | Partial (3/10 UI components) | **NEEDS WORK (0/1)** |
| **IV.3 User Mgmt** | User Activity Analytics & Insights Dashboard | **1** (Minor) | Partial (`GET /analytics` + indexed `ActivityEvent.jobId`) | Missing | **NEEDS WORK (0/1)** |
| **TOTAL** | **6 Majors (12 pts) + 8 Minors (8 pts)** | **20 pts** | **13 pts Done** | **4 / 15 Frontend pts Done** | **9 / 20 Ready** |

---

## Part 1 — Failing Mandatory Non-Module Requirements (Project Rejection Blockers)

Missing **any** item in this section causes an immediate **0 / Project Rejection** during evaluation even if all 20 module points work.

### 1.1 Accessible Privacy Policy & Terms of Service Pages (`III.2`, p. 8)
Subject requirement: *"Must be easily accessible from the application (e.g., footer links), contain relevant and appropriate content for your project, and not be placeholder or empty pages. Missing or inadequate Privacy Policy/Terms of Service pages will result in project rejection."*

* **Backend Tasks:**
  * None required (public Next.js pages served over HTTPS via NGINX `/`).
* **Frontend Tasks:**
  * [ ] Create `src/frontend/app/privacy/page.tsx` (**Privacy Policy**) with complete, ATS-specific content covering:
    * Personal data collected (name, email, phone, location, social links, uploaded resume files, cover letters, application status history).
    * How candidate resumes are processed by the AI Worker / LLM service for skill matching and summarization.
    * 42 Intra OAuth 2.0 profile data usage (`email`, `first_name`, `last_name`) and session JWT cookies.
    * Data storage separation (`auth_db` MongoDB vs `ats_db` PostgreSQL), retention, and user deletion/access rights.
  * [ ] Create `src/frontend/app/terms/page.tsx` (**Terms of Service**) with complete, ATS-specific rules covering:
    * Acceptable use for Applicants (accurate resume submissions, prohibited malicious uploads) and HR/Admin staff (confidentiality of candidate data, non-discrimination, authorized role usage).
    * Account suspension/termination (`active = false`) and limitation of liability.
  * [ ] Ensure `src/frontend/proxy.ts` does **not** block unauthenticated access to `/privacy` or `/terms`.
  * [ ] Add a visible footer (or persistent footer links) linking to `/privacy` and `/terms` on:
    * Public pages (`/` SSR Job Board, `/login`, `/register`, `/forgot-password`, `/reset-password`).
    * Authenticated dashboard layout (`src/frontend/app/dashboard/layout.tsx` or `Sidebar.tsx`).

### 1.2 Complete Root `README.md` (`II.1.1` & `VI`, pp. 4–6, 27–29)
`README.md` is currently `# ft_transcendence` (1 line). It must be written in **English** and satisfy every required section:

* **Documentation Tasks (`README.md`):**
  * [ ] **Line 1 (exact required italicized format):**
    `*This project has been created as part of the 42 curriculum by <login1>, <login2>, <login3>, <login4>.*`
  * [ ] **Description:** Clear project name, goal, and overview of key ATS features.
  * [ ] **Instructions:** All prerequisites (Docker, Docker Compose, Make, ports, `.env` variables from `.env.example`, 42 OAuth & Groq API key setup) and step-by-step single-command execution (`make up`).
  * [ ] **Resources & AI Usage Disclosure:** Classic technical references/docs used, **plus an explicit explanation of how AI tools were used** and for which specific tasks/parts of the project.
  * [ ] **Team Information:** Every team member listed on Line 1 with their assigned role(s) (**Product Owner [PO]**, **Project Manager [PM] / Scrum Master**, **Technical Lead / Architect**, **Developers**) and responsibilities.
  * [ ] **Project Management:** How tasks were broken down, meeting cadence, PM tools used (GitHub Issues/PRs, etc.), and communication channels (Discord/Slack).
  * [ ] **Technical Stack:** Frontend, Backend microservices, Databases (PostgreSQL 18 + MongoDB 8), NGINX, Socket.io, Prometheus/Grafana, and **justifications** for major technical choices.
  * [ ] **Database Schema:** Visual diagram (Mermaid ER diagram) + description of MongoDB `users`/`auth_tokens` collections and all 12 PostgreSQL Prisma tables, key fields, data types, relationships, and the cross-DB UUID boundary.
  * [ ] **Features List:** Complete list of implemented features, brief functionality description, and **which team member(s) built each feature**.
  * [ ] **Modules:** List of all claimed Major (2 pts) and Minor (1 pt) modules, total point calculation, justification for each choice, implementation summary, and **which team member(s) worked on each module**.
  * [ ] **Individual Contributions:** Detailed breakdown per member, specific components/modules owned, and technical challenges faced + how they were overcome.

### 1.3 Single-Command Startup, Browser Console & Input Validation Hygiene (`III.2` & `III.3`, pp. 8–9)
* **Backend / DevOps Tasks:**
  * [x] Aligned `Makefile` with `ats_db`, `auth_db`, and `src/ats-service` (PR #75) and hardened `auth-ci.yml` + `frontend-ci.yml` with Docker Buildx & Next.js typecheck (PR #76). *(Note: host-executed Prisma targets in `Makefile` still require `ats_db` to be reachable from the host or run inside Docker.)*
  * [x] **ATS Backend Cleanup & Hardening (`refactor/ats-cleanup-and-hardening`):** Removed 10 outdated root `.md` docs, split monolithic route files into `src/ats-service/src/routes/` (`jobs.ts`, `skills.ts`, `resumes.ts`, `applications.ts`, `notifications.ts`, `analytics.ts`), centralized error handling (`src/ats-service/src/middleware/errorHandler.ts`) and shared validation helpers (`src/ats-service/src/utils/validation.ts`), streamed resume uploads to disk, and indexed `ActivityEvent.jobId` with an overflow-safe backfill migration.
  * [ ] Verify `.env` on evaluation machine contains valid `LLM_API_KEY` and `FT_CLIENT_ID` / `FT_CLIENT_SECRET` (and optional `MAIL_USERNAME` / `MAIL_PASSWORD` if demonstrating live verification/reset emails).
* **Frontend Tasks:**
  * [ ] Audit every route in **latest stable Google Chrome** with DevTools open: **zero** JavaScript/React hydration errors, **zero** console warnings, and **zero** `console.log` statements (`RULES.md`).
  * [ ] Ensure responsive layout across mobile (`375px`), tablet (`768px`), and desktop (`1280px+`) — add mobile drawer/menu toggle for `Sidebar.tsx` (currently fixed width on mobile).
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

### Module 2: Real-Time Features Using WebSockets (`IV.1 Web` — Major: 2 pts)
*Already done on `dev`:* Full backend Socket.io server (`/api/ats/ws`), RS256 handshake auth, room isolation (`user:<uuid>`, `role:hr`, `job:<id>`), graceful shutdown, NGINX WSS upgrade, and `notification:deleted` typed event/emitter/tests (PR #77).

* **Backend Tasks:**
  * Backend WebSocket infrastructure is complete (only add new event triggers as needed when adding Job/Resume delete notifications below).
* **Frontend Tasks (Missing Rubric Sub-Bullet: `Real-time updates across clients`):**
  * [ ] Install `socket.io-client` in `src/frontend/package.json`.
  * [ ] Create a shared `useSocket` context/hook connecting to `wss://<host>/api/ats/ws` (`path: "/api/ats/ws"`, `auth: { token }`) whenever the user is authenticated, handling connect, disconnect, and token refresh/logout cleanly.
  * [ ] Subscribe HR/Admin views to job pipeline rooms (`socket.emit("job:subscribe", jobId)`) and leave on unmount (`job:unsubscribe`).
  * [ ] Reflect live events across multiple open browser sessions without page reload:
    * `job:created`, `job:updated`, `job:deleted` → update Job Boards & HR Job Management table live.
    * `application:created`, `application:moved`, `application:withdrawn` → move/add/update Kanban cards for HR and update application status timeline for the Applicant live.
    * `ai:analysis_started`, `ai:analysis_ready`, `ai:analysis_failed` → update AI score, badge, summary, and skill tags live on the application card/modal.
    * `notification:new`, `notification:read`, `notification:deleted` → increment/decrement unread badge, sync deletions, prepend notification list, and show non-blocking toast alert.

---

### Module 3: Advanced Permissions System (`IV.3 User Management` — Major: 2 pts)
*Already done on `dev`:* Backend Admin User CRUD (`GET /api/auth/users`, `GET/PATCH/DELETE /api/auth/users/{id}`, `POST /api/auth/create-user`), self-service `/api/auth/me`, and strict RBAC enforcement across `auth-api` and `ats-api`.

* **Backend Tasks:**
  * Backend RBAC & User CRUD endpoints are complete.
* **Frontend Tasks (Missing Rubric Sub-Bullets: `View, edit, delete users (CRUD)`, `Roles management`, `Different views and actions based on user role`):**
  * [x] **Role Context & RBAC Route Guards (PR #80 & PR #81):** Extended `UserContext` (`src/frontend/utils/UserContext.tsx`) with `role` and `department`, and enforced RS256 role-based route guards in both `src/frontend/proxy.ts` (`src/frontend/utils/roles.ts`, `src/frontend/utils/jwt.ts`) and Server Components (`getServerSession`, `requireServerRole` in `src/frontend/utils/serverFetch.ts`). *(Add `id`/`active` to `CurrentUser` if needed by client components.)*
  * [x] **Role-Aware Navigation & Dashboard Dispatch (PR #81):** Updated `Sidebar.tsx` to render distinct menus for `ROLE_APPLICANT`, `ROLE_HR`, and `ROLE_ADMIN` (with `HR View` section for Admin), dispatched `/dashboard` to `ApplicantDashboard` vs `HrDashboard` (`isAdmin`), and adapted `/dashboard/profile` (`ProfileForm.tsx`) for applicants vs staff.
  * [ ] **Admin User & Role Management Page (`/dashboard/users` — `ROLE_ADMIN` only):** *(Route & RBAC guard scaffolded as stub in `app/dashboard/(admin)/users/page.tsx`)*
    * List all users (`GET /api/auth/users`) with search/role filter.
    * Create new user modal (`POST /api/auth/create-user` with `ROLE_APPLICANT`, `ROLE_HR`, or `ROLE_ADMIN`).
    * Edit user role, `active` enable/disable toggle, department, and job title (`PATCH /api/auth/users/{id}`).
    * Delete user with confirmation modal (`DELETE /api/auth/users/{id}`).
  * [ ] **Admin Audit Logs Page (`/dashboard/audit` — `ROLE_ADMIN` only):** *(Route & RBAC guard scaffolded as stub in `app/dashboard/(admin)/audit/page.tsx`)*
    * Render paginated/filterable audit logs once `GET /api/ats/audit-logs` is exposed in `ats-api`.
  * [ ] **HR & Admin Job Management Page (`/dashboard/jobs` — `ROLE_HR` & `ROLE_ADMIN`):** *(Route & RBAC guard scaffolded as stub in `app/dashboard/(hr)/jobs/page.tsx`)*
    * List `DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED` jobs (including `workArrangement`: `HYBRID`, `ON_SITE`, `REMOTE`).
    * Create/Edit/Delete/Archive jobs (`POST /api/ats/jobs`, `PATCH /api/ats/jobs/:id`, `DELETE /api/ats/jobs/:id`) and manage attached skills (`POST/PATCH/DELETE /api/ats/jobs/:id/skills`) — accessible to all `ROLE_HR` and `ROLE_ADMIN` users.
  * [ ] **HR & Admin Kanban Pipeline Page (`/dashboard/candidates` — `ROLE_HR` & `ROLE_ADMIN`):** *(Route & RBAC guard scaffolded as stub in `app/dashboard/(hr)/candidates/page.tsx`)*
    * Multi-column drag-and-drop Kanban board driven by `GET /api/ats/statuses` and `PATCH /api/ats/applications/:id/status` (passing `version` for optimistic concurrency control and handling `409 VERSION_CONFLICT` by refreshing state).
    * Application detail drawer/modal showing candidate info (`GET /api/auth/users/{userId}`), cover letter, resume preview/download, status transition history with HR comments, and AI evaluation panel.
  * **Applicant Views (`ROLE_APPLICANT`) & Shared Account Pages:**
    * [x] `/dashboard/myapplications`: Lists applicant's submitted applications (`GET /api/ats/applications`), status progress (`AppProgress`), `All`/`In progress`/`Approved`/`Rejected`/`Withdrawn` tabs, and `"Withdraw"` action (`POST /api/ats/applications/:id/withdraw`), guarded by `requireServerRole(["ROLE_APPLICANT"])`.
    * [x] `/dashboard/profile`: Shared across all roles (`app/dashboard/profile/page.tsx`) — view & edit role-appropriate profile fields (`PATCH /api/auth/me` via `ProfileForm.tsx`), applicant-only resume upload/download (`ResumeSection.tsx`), and `"Verify email"` trigger in `Topbar.tsx` (`POST /api/auth/send-verification`).
    * [ ] `/dashboard/settings`: Change email (`PATCH /api/auth/me`), change password (`POST /api/auth/change-password`), and delete own account (`DELETE /api/auth/me`).

---

### Module 4: Complete LLM System Interface (`IV.4 Artificial Intelligence` — Major: 2 pts)
Subject p. 15 requires **all three** sub-bullets:
1. *Generate text and/or images based on user input.*
2. *Handle streaming responses properly.*
3. *Implement error handling and rate limiting.*

* **Backend Tasks:**
  * [x] **Job Skills Attachment & Guarded AI Reanalysis (`dev` + `refactor/ats-cleanup-and-hardening`):** Added `GET /api/ats/skills` (authenticated catalog) and `GET/POST/PATCH/DELETE /api/ats/jobs/:id/skills` (refactored into `src/ats-service/src/routes/skills.ts`) so HR/Admin can attach required skills and `ai-worker` receives real `required_skills`, and guarded async AI reanalysis failures in `src/ats-service/src/routes/applications.ts`. *(Optional: add `POST /api/ats/skills` if HR needs to add skills beyond the 12 seeded skills.)*
  * [ ] **Streaming User-Input LLM Endpoint (`ai-worker` + `ats-api` + `nginx`):**
    * In `src/ai-worker/main.py` & `aiEvaluation.py`: add `POST /generate/stream` using `AsyncOpenAI` with `stream=True` (`StreamingResponse(..., media_type="text/event-stream")`) that generates text from user input (e.g., interactive HR/Applicant AI assistant for drafting job descriptions, generating tailored interview questions for an application, or answering user prompts about a job/resume).
    * In `src/ats-service/`: expose authenticated `POST /api/ats/ai/stream` validating the user prompt (length, null bytes, RBAC context) and streaming SSE chunks (`data: {"token":"..."}\n\n` / `data: [DONE]\n\n`) with `X-Accel-Buffering: no` (and ensure `proxy_buffering off;` on the streaming route in `src/nginx/nginx.conf`).
  * [ ] **Rate Limiting (`ats-api`):** Add per-user (by JWT `sub`, fallback IP) rate limiting on `POST /api/ats/ai/stream` and `POST /api/ats/applications/:id/reanalyze` returning `429` with standard error JSON `{ "error": "RATE_LIMIT_EXCEEDED", "message": "..." }` and `Retry-After` header.
* **Frontend Tasks:**
  * [ ] Build an **Interactive AI Assistant / Generator Panel** (e.g., in HR Job creation/Kanban application drawer and/or dedicated AI Assistant drawer) where the user enters prompt instructions/context, sees **live token-by-token streaming text**, can stop generation mid-stream (`AbortController`), and sees clear error/rate-limit (`429`) banners.
  * [ ] Display structured AI Resume Evaluation (`matchScore`, `recommendation`, `summary`, `skillMatches` badges, and `"Re-analyze"` button) on HR application details.
  * [ ] Add required skills tag selector/input to the HR Create/Edit Job form.

---

### Module 5: File Upload & Management System (`IV.1 Web` — Minor: 1 pt)
Subject p. 13 requires **all six** sub-bullets:
1. *Support multiple file types (images, documents, etc.).*
2. *Client-side and server-side validation (type, size, format).*
3. *Secure file storage with proper access control.*
4. *File preview functionality where applicable.*
5. *Progress indicators for uploads.*
6. *Ability to delete uploaded files.*

* **Backend Tasks:**
  * [x] **NGINX Upload Gateway, Volume Permissions & Disk-Streamed Uploads (`dev` + `refactor/ats-cleanup-and-hardening`):** Aligned `11m` `client_max_body_size` and proxy headers for `/api/ats/resumes` and `/api/ats/avatars` in `src/nginx/nginx.conf`, fixed `resume_uploads` volume `uid 1000` ownership in `docker-compose.yml` + `src/ai-worker/Dockerfile`, and switched `POST /api/ats/resumes` in `src/ats-service/src/routes/resumes.ts` to stream PDF uploads directly to disk with magic-byte (`%PDF-` / `%%EOF`) validation instead of buffering in memory.
  * [ ] **Delete Uploaded Files:** Add `DELETE /api/ats/resumes/:id` in `src/ats-service/src/routes/resumes.ts` verifying ownership (`userId === req.user.sub` or `ROLE_ADMIN`), removing the file from `/resume-uploads` (or soft-deleting if attached to historical records while blocking further downloads and unlinking unreferenced files), and update `GET /api/ats/resumes` to filter `deletedAt: null`.
  * [ ] **Multiple File Types Support (Images + Documents):**
    * Add image upload, magic-byte validation (`PNG`, `JPEG`, `WEBP`, e.g. max 5 MiB), access-controlled serving, and deletion for **User Profile Avatars** (e.g., `POST / GET / DELETE /api/ats/avatars` or in `auth-api`/`ats-api` shared volume) **and/or** support `.txt` / `.docx` resume documents alongside `.pdf` in `resumesRouter` (`src/ats-service/src/routes/resumes.ts`) + `src/ai-worker/pdfExtractor.py`.
* **Frontend Tasks:**
  * [x] **PDF Resume Upload & Apply Flow (`dev` — PR #79):** Wired `"Apply"` modal in `JobDetails.tsx` (attached skills, resume selector/uploader, cover letter, `POST /api/ats/applications`) and PDF upload/download in `ResumeSection.tsx` on `/dashboard/profile`.
  * [x] **Client-Side Validation (`dev` — PR #79):** Added `validateResumeFile()` in `src/frontend/utils/resume.ts` (`.pdf`, `application/pdf`, non-empty, max `10 MB`) with immediate inline feedback before upload starts.
  * [x] **Upload Progress Bar (`dev` — PR #79):** Implemented real `0%–100%` upload progress via `XMLHttpRequest` (`xhr.upload.onprogress`) in `utils/resume.ts`, `ResumeSection.tsx`, and `JobDetails.tsx`.
  * [ ] **Remaining File Management UI:** Wire Profile Avatar image upload/preview/delete (`ProfilePic.tsx`), inline PDF preview modal/new tab, and `"Delete file"` confirmation button once backend endpoints exist.

---

### Module 6: Complete Notification System (`IV.1 Web` — Minor: 1 pt)
Subject p. 12: *"A complete notification system for **all creation, update, and deletion actions**."*

* **Backend Tasks:**
  * [x] Added `notification:deleted` typed WebSocket event, `emitNotificationDeleted` emitter, and multi-tab test (PR #77).
  * [ ] Expand `NotificationType` in `src/postgres/ats-db/prisma/schema.prisma` (create a Prisma migration) to cover creation, update, and **deletion** events across entities (e.g., `JOB_CREATED`, `JOB_UPDATED`, `JOB_DELETED`, `RESUME_UPLOADED`, `RESUME_DELETED`, `APPLICATION_WITHDRAWN`).
  * [ ] Emit & persist notifications (`prisma.notification.create...` + `emitNotification(...)`) in `src/ats-service/src/routes/jobs.ts` (on job create, update, delete) and `src/ats-service/src/routes/resumes.ts` (on resume upload and resume delete), in addition to the existing application/AI events.
  * [ ] Add `DELETE /api/ats/notifications/:id` (and optional `DELETE /api/ats/notifications` clear-all) in `src/ats-service/src/routes/notifications.ts` calling `emitNotificationDeleted(...)`.
* **Frontend Tasks:**
  * [ ] Replace the stub in `src/frontend/app/dashboard/notifications/page.tsx` with a complete Notifications Center:
    * Unread / All filter tabs, `"Mark as read"`, `"Mark all as read"`, `"Delete"` button, and pagination.
    * Deep-link navigation to the relevant job or application when clicking a notification.
    * Replace the hardcoded `count: 11` in `Sidebar.tsx` with the live unread badge count + real-time toast popup when `notification:new` arrives via Socket.io.

---

### Module 7: Advanced Search (`IV.1 Web` — Minor: 1 pt)
Subject p. 13: *"Implement advanced search functionality with **filters, sorting, and pagination**."*

* **Backend Tasks:**
  * [x] **Base Search Filters (`dev`):** Added `skillId`, `location` (case-insensitive substring), `employmentType`, `status`, `dateFrom`, and `dateTo` filters to both `GET /api/ats/jobs` and `GET /api/ats/applications` (plus `jobId` & `statusId` on applications) with pagination (`page`, `limit`, `total`).
  * [ ] **Remaining Search & Sorting (`routes/jobs.ts` & `routes/applications.ts`):**
    * Add **sorting** (`sortBy`: `createdAt`, `salaryMin`, `salaryMax`, `deadline`, `title` / `appliedAt`, `updatedAt`, and `order`: `asc` | `desc`) — required by rubric.
    * Add keyword search (`q`), `salaryMin` / `salaryMax`, `workArrangement` filter on jobs, and `recommendation` filter on applications (plus `totalPages` convenience field).
* **Frontend Tasks:**
  * [ ] Upgrade `Filterbar.tsx` and `BrowseJobs.tsx` (and HR Jobs/Applications views) to query the backend with URL-synced **keyword search**, **multi-criteria filters**, a **Sort By / Order selector**, and visible **Pagination controls** (`Previous`, page numbers, `Next`, total count).

---

## Part 3 — Additional Scoped Minor Modules (1 Ready, 2 Remaining)

### Module 8: Server-Side Rendering — SSR (`IV.1 Web` — Minor: 1 pt) — **READY (1/1)**
Subject p. 12: *"Server-Side Rendering (SSR) for improved performance and SEO."*

* **Backend / Infra Tasks:**
  * [x] Added `ATS_API_URL=http://ats-api:3000`, `AUTH_API_URL`, and `JWT_PUBLIC_KEY` to `frontend` in `docker-compose.yml` and `.env.example` (PR #75 & PR #80) for internal Next.js server-to-server fetches and server-side RS256 verification.
* **Frontend Tasks:**
  * [x] **Authenticated Dashboard SSR & SEO Metadata (PR #80 & PR #81):** Implemented server-side data fetching (`src/frontend/utils/serverFetch.ts`: `getServerCurrentUser`, `getServerSession`, `requireServerRole`, `getServerJobs`, `getServerApplications`, `getServerResumes`) and RS256 session verification (`src/frontend/utils/jwt.ts`, `src/frontend/proxy.ts`, `/session/clear`) across `dashboard/layout.tsx`, `dashboard/page.tsx` (`ApplicantDashboard` / `HrDashboard`), `myapplications/page.tsx`, and `profile/page.tsx`, with route-level `metadata` / dynamic `generateMetadata` and `title.template` in `app/layout.tsx`.
  * [ ] *(Optional enhancement)* Add a public unauthenticated SSR Job Board at `/` (currently redirects to `/login`) if guest browsing/SEO is desired.

---

### Module 9: Custom-Made Design System (`IV.1 Web` — Minor: 1 pt)
Subject p. 12: *"Custom-made design system with reusable components, including a proper color palette, typography, and icons (**minimum: 10 reusable components**)."*

* **Backend Tasks:**
  * None.
* **Frontend Tasks:**
  * [ ] Define explicit design tokens in `src/frontend/app/globals.css` (`@theme` / CSS custom properties for brand/surface/semantic status colors, Poppins typography scale, spacing, border radii, shadows, focus rings).
  * [ ] Add a consistent reusable `Icon` component / SVG icon set (or `lucide-react` wrapped in design-system icon primitives).
  * [ ] Build **at least 10 reusable, typed UI components** under `src/frontend/components/ui/` (**3/10 started:** `Button`, `Input`, `Tag` exist in `src/frontend/components/ui/`) and refactor pages to use them instead of duplicated raw Tailwind strings:
    1. `Button` (variants: `primary`, `secondary`, `outline`, `danger`, `ghost`; sizes; `loading` state)
    2. `Input` (label, error message, leading/trailing icon)
    3. `Textarea` (label, character counter, error state)
    4. `Select` (styled accessible dropdown with label & error state)
    5. `Badge` / `Tag` (semantic status & skill match variants)
    6. `Card` (standardized surface container)
    7. `Modal` / `Dialog` (Escape key, backdrop click, ARIA `role="dialog"`, focus handling)
    8. `Alert` / `Toast` (inline & floating feedback banners)
    9. `Pagination` (reusable page switcher)
    10. `ProgressBar` (used for file upload % and AI match score)
    11. `Avatar` (uploaded image with initials fallback)
    12. `EmptyState` / `Skeleton` (loading & zero-data states)

---

### Module 10: User Activity Analytics & Insights Dashboard (`IV.3 User Management` — Minor: 1 pt)
Subject p. 14: *"User activity analytics and insights dashboard."*

* **Backend Tasks:**
  * [x] **Activity & Audit Logging (`dev`):** Added `recordActivity()` in `src/ats-service/src/activity.ts` writing transactional `AuditLog` + `ActivityEvent` rows on job CRUD, job skill changes, and application create/move/withdraw. *(Extend to resume upload/delete and AI completion when those endpoints are updated.)*
  * [x] **Core ATS Analytics & Indexed `jobId` (`dev` + `refactor/ats-cleanup-and-hardening`):** Exposed `GET /api/ats/analytics` (`ROLE_HR` / `ROLE_ADMIN`, optional `?jobId=`) in `src/ats-service/src/routes/analytics.ts` returning `totalJobs`, `totalApplications`, `activeApplications`, `terminalApplications`, Kanban `pipeline` counts, `applicationsByJob`, and `activity` counts by `eventType`, backed by the new indexed `ActivityEvent.jobId` column (`@@index([jobId, eventType])`) and safe backfill migration.
  * [ ] **Audit Logs Listing Endpoint (`ats-api`):** Expose `GET /api/ats/audit-logs` (`ROLE_ADMIN`, paginated + filterable by `entityType` / `action` / `userId` / date range) to power the scaffolded `/dashboard/audit` page.
  * [ ] *(Optional enrichments for richer charts)* Expose `GET /api/auth/stats` (`ROLE_HR` / `ROLE_ADMIN`) in `src/auth-service/` (user counts by role, verified/active breakdown) and add daily application volume trends / AI recommendation distribution to `GET /api/ats/analytics`.
* **Frontend Tasks:**
  * [ ] Populate `HrDashboard.tsx` (`/dashboard` for HR & Admin) and/or `/dashboard/analytics` with KPI metric cards, visual charts/bars (daily application volume trend, Kanban stage conversion funnel, user role & login activity breakdown, AI match breakdown), date-range filter (`7d` / `30d` / `All`), and wire `/dashboard/audit` to the audit log feed.

---

## Part 4 — Optional Fast Extra Buffer Modules (+1 to +2 Extra Points Insurance)

If the team wants **21–22 points** so even an unexpected Major module deduction during peer defense still lands **125 / 100**:

1. **Support for Additional Browsers (`IV.2` — Minor: 1 pt):** Test and verify every feature in **Chrome + Firefox + Edge/Safari** (0 console errors, consistent layout), fix any CSS/file-preview quirks, and document supported browsers & any limitations in `README.md`.
2. **GDPR Compliance Features (`IV.8` — Minor: 1 pt):** `DELETE /api/auth/me`, `GdprRequest` in Prisma, and `EmailService` already exist. Add a `"Download My Data"` endpoint/button exporting the user's profile + applications/resumes as readable JSON, cascade-delete the user's `ats_db` applications/resumes on account deletion, log `GdprRequest`, and send confirmation emails via `EmailService`.
3. **Two-Factor Authentication — 2FA (`IV.3` — Minor: 1 pt):** Reuse `TokenService` + `EmailService` (or TOTP QR codes) to add an opt-in 2FA toggle in `/dashboard/settings` requiring a 6-digit verification code at login when enabled.

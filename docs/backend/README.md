# Backend Documentation

Ground-truth technical reference for all implemented ATS backend microservices, databases, real-time WebSockets, AI evaluation pipeline, observability stack, and remaining backend work for upcoming issues.

## Documentation Index

| Document | Scope |
| :--- | :--- |
| [auth-service.md](./auth-service.md) | Spring Boot Auth & Identity API (`/api/auth/*`), MongoDB `users` & `auth_tokens` schemas, 42 OAuth 2.0, email verification, password reset, admin user CRUD |
| [ats-service-api.md](./ats-service-api.md) | Express 5 Core ATS REST API (`/api/ats/*`), search filters, disk-streamed PDF uploads, Kanban optimistic locking, centralized error handling, Socket.io WebSockets (`/api/ats/ws`), and route development conventions |
| [database-and-prisma.md](./database-and-prisma.md) | Dual-database topology (`ats_db` PostgreSQL 18 + `auth_db` MongoDB 8), Prisma 7 schema (15 models, 10 enums), migrations, idempotent seeding, and Docker build-context schema preparation |
| [ai-worker-and-monitoring.md](./ai-worker-and-monitoring.md) | FastAPI AI Worker (`/parse`, `/health`, `/metrics`), `ats-api` async evaluation lifecycle, Prometheus scraping & alert rules, and Grafana provisioning |

---

## 1. Service & Network Topology (`docker-compose.yml`)

All external traffic enters through **NGINX over HTTPS (`https://localhost:443`)**. Internal data stores and monitoring scrapers stay isolated on `backend_net`.

```mermaid
flowchart LR
    Client["Browser / Client"] -->|"HTTPS :443"| Nginx["nginx (frontend_net)"]
    Nginx -->|"/"| Frontend["frontend :3000"]
    Nginx -->|"/api/auth/"| AuthApi["auth-api :8080"]
    Nginx -->|"/api/ats/ (REST + WSS)"| AtsApi["ats-api :3000"]
    Nginx -->|"/grafana/"| Grafana["grafana :3001"]
    Nginx -->|"/adminer/"| Adminer["adminer :8080"]

    AuthApi -->|"backend_net"| AuthDb["auth_db (MongoDB 8 :27017)"]
    AtsApi -->|"backend_net"| AtsDb["ats_db (PostgreSQL 18 :5432)"]
    AtsApi -->|"POST /parse"| AiWorker["ai-worker :8000"]
    AtsApi --- Vol[("resume_uploads")]
    AiWorker -.->|"read-only"| Vol

    Prom["prometheus :9090 (backend_net)"] -->|"scrape /metrics"| AtsApi
    Prom -->|"scrape /actuator/prometheus"| AuthApi
    Prom -->|"scrape /metrics"| AiWorker
    Grafana -->|"PromQL"| Prom
```

### NGINX Gateway Routes (`src/nginx/nginx.conf`)

| Public Path | Upstream | Special Config |
| :--- | :--- | :--- |
| `/` | `http://frontend:3000` | HTTP/1.1 + WebSocket `Upgrade` (Next.js HMR) |
| `/api/auth/` | `http://auth-api:8080` | `Host`, `X-Real-IP` |
| `~ ^/api/ats/(resumes\|avatars)/?$` | `http://ats-api:3000` | `client_max_body_size 11m` |
| `/api/ats/` | `http://ats-api:3000` | HTTP/1.1 + WebSocket `Upgrade`, `3600s` read/send timeouts (Socket.io at `/api/ats/ws`) |
| `/grafana/` | `http://grafana:3001` | HTTP/1.1 + WebSocket `Upgrade` (Grafana Live) |
| `/adminer/` | `http://adminer:8080/` | Trailing slash on `proxy_pass` required |

Metrics endpoints (`/metrics`, `/actuator/prometheus`) are **not** proxied by NGINX and return `404` externally.

---

## 2. Universal Backend Contracts

### Standard Error Payload
Every `4xx` and `5xx` JSON response across `auth-api`, `ats-api`, and `ai-worker` follows:

```json
{
  "error": "SHORT_ERROR_CODE",
  "message": "Human-readable description of what went wrong."
}
```

### Asymmetric JWT (`RS256`) & RBAC
- **Issued by:** `auth-api` using `JWT_PRIVATE_KEY` (default TTL `JWT_EXPIRATION_MS=7200000` / 2 hours).
- **Verified by:** `auth-api`, `ats-api` (HTTP + Socket.io handshake), and `frontend` SSR (`proxy.ts` + `serverFetch.ts`) using `JWT_PUBLIC_KEY`.
- **Claims:**
  ```json
  {
    "sub": "<user-uuid>",
    "email": "user@example.com",
    "role": "ROLE_APPLICANT | ROLE_HR | ROLE_ADMIN",
    "firstName": "Jane",
    "lastName": "Doe",
    "iat": 1730000000,
    "exp": 1730007200
  }
  ```
- **Auth status codes:**
  - `401 UNAUTHORIZED` — Missing, malformed, invalid, or expired JWT.
  - `403 FORBIDDEN` — Authenticated caller lacks the required role (`ROLE_APPLICANT`, `ROLE_HR`, or `ROLE_ADMIN`) or resource ownership.
- **Identity rule:** Never trust a client-supplied user ID in request bodies; always derive the caller from the verified JWT `sub` and `role` claims.
- **HR job management rule:** Any `ROLE_HR` or `ROLE_ADMIN` user can manage any job posting, job skill, or candidate application (no per-recruiter ownership lock).

### Cross-Database Ownership Boundary
- `auth_db` (MongoDB) owns `users` and `auth_tokens`.
- `ats_db` (PostgreSQL) owns jobs, skills, resumes, applications, Kanban statuses/history, AI analyses, notifications, audit logs, activity events, and GDPR requests.
- `ats_db` stores user references (`createdBy`, `userId`, `changedBy`, etc.) as plain `@db.Uuid` strings populated from `req.user.sub`. Never attempt cross-database joins or foreign keys to `users`.

---

## 3. Common Development & Verification Commands

Run from the repository root via `Makefile`:

```bash
make up             # Build and start the full stack
make ps             # Check container health/status
make logs s=ats-api # Tail logs for a specific service
make db-deploy      # Apply Prisma migrations inside ats-api
make db-seed        # Seed 7 Kanban statuses and 12 starter skills inside ats-api
make db-shell       # Open psql on ats_db (ats_core_db)
make auth-db-shell  # Open mongosh on auth_db (auth_service_db)
make ats-test       # Run ATS TypeScript typecheck + automated test suite (host Node 22)
```

### CI Workflows (`.github/workflows/`)
- `database-ci.yml` — Runs Prisma generate, `migrate deploy`, `migrate status`, `seed`, `typecheck`, `tsc -p tsconfig.build.json`, `npm test`, and Docker Buildx for `ats-api` against PostgreSQL 18.
- `auth-ci.yml` — Builds and tests `auth-api` (Maven / Java 21) and verifies its Docker image.
- `frontend-ci.yml` — Runs `next typegen`, `tsc --noEmit`, advisory `npm run lint`, `npm run build`, and Docker Buildx.

---

## 4. Known Backend Gaps for Upcoming Issues

The following backend work is **not yet implemented** and is tracked for upcoming frontend/rubric tickets (see [ROADMAP_125_POINTS.md](../../ROADMAP_125_POINTS.md)):

| Gap | Target Service | Blocks / Related Scope |
| :--- | :--- | :--- |
| `GET /api/ats/audit-logs` (paginated, filterable for `ROLE_ADMIN`) | `ats-api` | `/dashboard/audit` page (Admin Audit Logs UI) |
| `DELETE /api/ats/resumes/:id` + soft-delete filtering (`deletedAt: null`) in `GET /api/ats/resumes` | `ats-api` | Resume delete button in `ResumeSection.tsx` & File Upload module |
| Profile avatar upload/serve/delete (`/api/ats/avatars` or `auth-api`) | `ats-api` / `auth-api` | `ProfilePic.tsx` & multi-file-type requirement |
| `DELETE /api/ats/notifications/:id` + notifications for job/resume create, update, delete | `ats-api` + Prisma | Complete Notification System module |
| Sorting (`sortBy`, `order`), keyword search (`q`), `salaryMin`/`salaryMax`, `workArrangement`, `recommendation` filters | `ats-api` | Advanced Search module |
| Streaming user-input LLM endpoint (`POST /generate/stream` -> `POST /api/ats/ai/stream`) + `429` rate limiting | `ai-worker` + `ats-api` + `nginx` | LLM System Interface module |
| `POST /api/ats/skills` *(optional)* | `ats-api` | Custom skill creation beyond the 12 seeded skills |
| GDPR export & cross-service deletion cleanup *(optional)* | `auth-api` + `ats-api` | `GdprRequest` model / optional GDPR module |

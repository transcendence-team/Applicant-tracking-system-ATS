# AI Worker (`ai-worker`) & Observability (Prometheus + Grafana)

## Part 1 — AI Worker (`src/ai-worker/`)

Python / FastAPI microservice on `backend_net` (port `8000`, internal only — not exposed through NGINX) that extracts text from uploaded PDF resumes and evaluates candidate fit against a job posting via an OpenAI-compatible LLM API (Groq by default).

### Source Layout
| File | Purpose |
| :--- | :--- |
| `src/ai-worker/main.py` | FastAPI app, `/health`, `/metrics`, `/parse`, `RESUME_UPLOAD_DIR` path traversal guard, `asyncio.Semaphore(MAX_CONCURRENT_EVALUATIONS)`, Prometheus counters/histograms |
| `src/ai-worker/pdfExtractor.py` | PDF text extraction (`pdfplumber`), run in a worker thread via `asyncio.to_thread` |
| `src/ai-worker/aiEvaluation.py` | `AsyncOpenAI` client, Pydantic `CandidateEvaluation` & `SkillMatch` schemas, constrained decoding (`beta.chat.completions.parse`) with `json_object` fallback |
| `src/ai-worker/prompts.py` | System/user prompt templates and JSON schema field descriptions |

### Internal HTTP Contract (`http://ai-worker:8000`)

#### `GET /health`
Returns `200 OK`: `{ "status": "ok", "service": "ai-worker" }`.

#### `POST /parse`
Called asynchronously by `ats-api` (`src/ats-service/src/resumeAnalysis.ts`, 180s timeout) after `POST /api/ats/applications` and `POST /api/ats/applications/:id/reanalyze`.

**Request Body:**
```json
{
  "application_id": 101,
  "resume_id": 5,
  "file_path": "/resume-uploads/<uuid>.pdf",
  "job_id": 12,
  "job_title": "Full-Stack Software Engineer",
  "job_description": "We are seeking...",
  "required_skills": ["Node.js", "TypeScript", "PostgreSQL"]
}
```

**Success Response (`200 OK`):**
```json
{
  "status": "COMPLETED",
  "application_id": 101,
  "resume_id": 5,
  "job_title": "Full-Stack Software Engineer",
  "extracted_text": "...",
  "evaluation": {
    "summary": "Strong backend match...",
    "match_score": 84.5,
    "recommendation": "STRONG_MATCH",
    "skills": [
      { "skill_name": "TypeScript", "match_type": "EXACT", "explanation": "..." }
    ]
  }
}
```
- `match_score`: `0.0`–`100.0`
- `recommendation`: `STRONG_MATCH | MATCH | PARTIAL_MATCH | NO_MATCH`
- `match_type`: `EXACT | RELATED | MISSING`

**Error Responses:**
- `400 INVALID_RESUME_PATH` — `file_path` resolves outside `RESUME_UPLOAD_DIR`.
- `404 RESUME_NOT_FOUND` — PDF file missing on shared read-only `resume_uploads` volume.
- `422 EMPTY_RESUME_TEXT` — PDF contained no extractable text (or Pydantic validation error).
- `500 <ExceptionType>` — Upstream LLM or unexpected runtime failure.

### `ats-api` Async Integration Lifecycle (`src/ats-service/src/resumeAnalysis.ts`)
1. Claims `AiAnalysis` row (`PENDING` → `PROCESSING`), updates `ResumeExtraction` to `PROCESSING`, and broadcasts `ai:analysis_started` to `job:<jobId>` and `role:hr`.
2. Calls `POST http://ai-worker:8000/parse` and strictly validates the response structure and enum members.
3. On success: transactionally saves `ResumeExtraction` (`COMPLETED`), `AiAnalysis` (`COMPLETED` + `AiSkillMatch` rows), creates `AI_ANALYSIS_READY` notifications for `job.createdBy` (and any `job.recruiters`), broadcasts `ai:analysis_ready` to staff/job rooms, and emits `notification:new`.
4. On failure: marks `AiAnalysis` and `ResumeExtraction` as `FAILED` and broadcasts `ai:analysis_failed`.

### Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `RESUME_UPLOAD_DIR` | `/resume-uploads` | Shared read-only mount (`:ro`) holding uploaded PDFs |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible inference base URL |
| `LLM_MODEL` | `qwen/qwen3.8-27b` | Model identifier |
| `LLM_API_KEY` | *(required in `.env`)* | API key for LLM provider |
| `LLM_TIMEOUT_SECONDS` | `30.0` | Upstream LLM request timeout (`max_retries=2`) |
| `MAX_CONCURRENT_EVALUATIONS` | `10` | Concurrency cap enforced by `asyncio.Semaphore` |

### Planned Extension (LLM Module)
To satisfy the streaming + rate-limiting rubric requirements, add `POST /generate/stream` (SSE via `AsyncOpenAI(..., stream=True)`) in `ai-worker`, proxy it via authenticated `POST /api/ats/ai/stream` with per-user `429 RATE_LIMIT_EXCEEDED` rate limiting in `ats-api`, and disable proxy buffering on that location in `src/nginx/nginx.conf`.

---

## Part 2 — Monitoring & Alerting (Prometheus + Grafana)

### Architecture & Network Isolation
- **Prometheus (`prometheus:9090`):** Runs **only on `backend_net`** (no published host port) with `7d` TSDB retention. Scrapes every `15s`:
  - `ats-api:3000/metrics` (`prom-client`)
  - `auth-api:8080/actuator/prometheus` (Spring Boot Actuator + Micrometer)
  - `ai-worker:8000/metrics` (`prometheus-fastapi-instrumentator` + custom `prometheus_client` metrics)
  - `localhost:9090/metrics` (self)
- **Grafana (`grafana:3001`):** Connected to `frontend_net` and `backend_net`, proxied via NGINX at **`https://localhost/grafana/`** (`GF_SECURITY_ADMIN_USER` / `GF_SECURITY_ADMIN_PASSWORD`, sign-ups disabled).

### Key Custom Metrics
| Service | Metric | Type | Labels |
| :--- | :--- | :--- | :--- |
| `ats-api` | `ats_http_requests_total` | Counter | `method`, `route` (normalized), `status_code` |
| `ats-api` | `ats_http_request_duration_seconds` | Histogram | `method`, `route`, `status_code` |
| `ats-api` | `ats_websocket_connections_active` | Gauge | — |
| `ats-api` | `ats_websocket_events_total` | Counter | `event` |
| `ai-worker` | `ai_evaluations_total` | Counter | `status` (`completed`, `failed`, `invalid_path`, `empty_resume`, `not_found`) |
| `ai-worker` | `ai_evaluation_duration_seconds` | Histogram | — (`0.5s`..`60s` buckets) |

### Provisioned Dashboards & Alert Rules (`src/monitoring/`)
- **Grafana Datasource:** `src/monitoring/grafana/provisioning/datasources/prometheus.yml` (`uid: prometheus`, default).
- **Grafana Dashboard:** `src/monitoring/grafana/dashboards/ats-overview.json` (**ATS Microservices Overview**, 10 panels covering service health, HTTP traffic, 5xx rates, P95 latency, WebSockets, AI worker outcomes, and memory).
- **Alert Rules (`src/monitoring/prometheus/alert.rules.yml` + `src/monitoring/grafana/provisioning/alerting/alerts.yml`):**
  - `ServiceDown` (`critical`) — `up == 0` for `30s` on `ats-api`, `auth-api`, or `ai-worker`.
  - `HighHttp5xxRate` (`warning`) — >5% 5xx rate over `5m` for `1m`.
  - `HighApiLatencyP95` (`warning`) — P95 HTTP latency > `2s` over `5m` for `2m`.
  - `AiWorkerEvaluationFailures` (`warning`) — `increase(ai_evaluations_total{status="failed"}[5m]) > 0` for `1m`.

# Monitoring System (Prometheus & Grafana)

Full technical summary of the **Monitoring System** added on branch `feature/monitoring`: what was added, why each design choice was made, how it works across microservices, every modified/created file with exact code, and verification results.

---

## 1. Architecture & Why It Was Built This Way

The ATS microservices are split across two Docker networks: `frontend_net` (public ingress via NGINX) and `backend_net` (isolated backend services and databases).

```mermaid
flowchart LR
    Browser["Browser / Evaluator"] -->|"HTTPS :443 (/grafana/)"| Nginx["nginx (frontend_net)"]
    Nginx -->|"http://grafana:3001"| Grafana["grafana (frontend_net + backend_net)"]
    Grafana -->|"PromQL http://prometheus:9090"| Prom["prometheus (backend_net)"]
    Prom -->|"GET /metrics"| AtsApi["ats-api:3000"]
    Prom -->|"GET /actuator/prometheus"| AuthApi["auth-api:8080"]
    Prom -->|"GET /metrics"| AiWorker["ai-worker:8000"]
```

### Key Architectural Decisions
1. **Strict Network & Metrics Isolation:**
   * `prometheus` runs **only on `backend_net`** with no published host ports (`9090` is internal only).
   * Service metrics are exposed on `/metrics` (`ats-api`, `ai-worker`) and `/actuator/prometheus` (`auth-api`). Because NGINX only proxies `/`, `/api/auth/`, `/api/ats/`, `/adminer/`, and `/grafana/`, external requests to `https://localhost/metrics` or `https://localhost/actuator/prometheus` cannot reach the metrics endpoints (`HTTP 404`).
   * `grafana` sits on both `frontend_net` (to be served via NGINX at `https://localhost/grafana/`) and `backend_net` (to query `http://prometheus:9090`), listening on port `3001` as specified in `TECH_STACK.md`.
2. **Zero-Click Auto-Provisioning:**
   * Prometheus datasource (`prometheus.yml`) and the **ATS Microservices Overview** dashboard (`ats-overview.json`) are mounted read-only into Grafana provisioning folders so dashboards load immediately after `docker compose up` with zero manual UI configuration.
3. **Low-Cardinality & Resource-Bounded Footprint:**
   * Express metrics normalize route labels (`req.baseUrl + req.route.path`, falling back to `unmatched`) so dynamic IDs like `/api/ats/jobs/42` never cause Prometheus label explosion.
   * Both `prometheus` and `grafana` are capped at `256M` RAM / `0.50` CPU with a `7d` Prometheus retention policy and `json-file` log rotation matching the rest of `docker-compose.yml`.

---

## 2. File Inventory

### Created Files
| File | Purpose |
| :--- | :--- |
| `src/ats-service/src/metrics.ts` | Prometheus registry, default Node.js metrics, HTTP counters/histograms, WebSocket gauge/counter, Express middleware & `/metrics` handler |
| `src/ats-service/test/metrics.test.ts` | Automated test verifying `/metrics` exposition and HTTP/WebSocket metric collection |
| `src/monitoring/prometheus/prometheus.yml` | Prometheus scrape config for `prometheus`, `ats-api`, `auth-api`, and `ai-worker` |
| `src/monitoring/grafana/provisioning/datasources/prometheus.yml` | Auto-provisions Prometheus as Grafana's default datasource (`uid: prometheus`) |
| `src/monitoring/grafana/provisioning/dashboards/dashboards.yml` | Tells Grafana to load JSON dashboards from `/var/lib/grafana/dashboards` |
| `src/monitoring/grafana/dashboards/ats-overview.json` | 10-panel Grafana dashboard covering health, traffic, errors, P95 latency, WebSockets, AI worker, and memory |

### Modified Files
| File | What Changed & Why |
| :--- | :--- |
| `src/ats-service/package.json` & `package-lock.json` | Added `prom-client` (`^15.1.3`) to expose Prometheus metrics from Node.js |
| `src/ats-service/src/server.ts` | Registered `metricsMiddleware` and mounted `GET /metrics` |
| `src/ats-service/src/websocket/index.ts` | Increments/decrements `ats_websocket_connections_active` on socket connect/disconnect and resets on shutdown |
| `src/ats-service/src/websocket/events.ts` | Increments `ats_websocket_events_total` labeled by event name on every broadcast |
| `src/auth-service/pom.xml` | Added `spring-boot-starter-actuator` and `micrometer-registry-prometheus` |
| `src/auth-service/src/resources/application.yaml` | Exposed `health,prometheus` actuator endpoints and tagged metrics with `application: auth-service` |
| `src/ai-worker/requirements.txt` | Added `prometheus-fastapi-instrumentator` |
| `src/ai-worker/main.py` | Instrumented FastAPI with `/metrics` plus custom `ai_evaluations_total` and `ai_evaluation_duration_seconds` metrics |
| `src/nginx/nginx.conf` | Added `location /grafana/` reverse proxy with WebSocket `Upgrade` headers for Grafana Live |
| `docker-compose.yml` | Added `prometheus` and `grafana` services, persistent `prometheus_data` / `grafana_data` volumes, and `nginx` dependency on `grafana` |
| `.env.example` | Added `GF_SECURITY_ADMIN_USER` and `GF_SECURITY_ADMIN_PASSWORD` |

---

## 3. Code Added by Service

### A. Core ATS Service (`src/ats-service/`)

#### Why & How
* `prom-client` collects default Node.js process metrics (CPU, RSS memory, GC, event-loop lag) plus custom HTTP and Socket.io metrics.
* Mounting `metricsMiddleware` before routes tracks request count and latency across every Express endpoint while skipping `/metrics` itself.
* `websocket/index.ts` and `websocket/events.ts` track real-time active Socket.io connections and emitted event rates without impacting Socket.io latency.

#### `src/ats-service/src/metrics.ts`
```ts
import type { Request, RequestHandler, Response } from 'express';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export const metricsRegistry = new Registry();

collectDefaultMetrics({ register: metricsRegistry });

export const httpRequestsTotal = new Counter({
    name: 'ats_http_requests_total',
    help: 'Total HTTP requests processed by ats-api',
    labelNames: ['method', 'route', 'status_code'] as const,
    registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new Histogram({
    name: 'ats_http_request_duration_seconds',
    help: 'HTTP request latency in seconds for ats-api',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [metricsRegistry],
});

export const websocketConnectionsActive = new Gauge({
    name: 'ats_websocket_connections_active',
    help: 'Number of active Socket.io client connections on /api/ats/ws',
    registers: [metricsRegistry],
});

export const websocketEventsTotal = new Counter({
    name: 'ats_websocket_events_total',
    help: 'Total Socket.io events emitted by ats-api',
    labelNames: ['event'] as const,
    registers: [metricsRegistry],
});

/**
 * Resolves a low-cardinality route label from an Express request so dynamic IDs
 * do not explode Prometheus series cardinality.
 */
function resolveRouteLabel(req: Request): string {
    if (req.route?.path) {
        const routePath = typeof req.route.path === 'string' ? req.route.path : String(req.route.path);
        return `${req.baseUrl}${routePath}`;
    }
    return 'unmatched';
}

/**
 * Express middleware recording HTTP request counts and response durations.
 */
export const metricsMiddleware: RequestHandler = (req, res, next) => {
    if (req.path === '/metrics') {
        next();
        return;
    }

    const start = process.hrtime.bigint();
    res.on('finish', () => {
        const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
        const labels = {
            method: req.method,
            route: resolveRouteLabel(req),
            status_code: String(res.statusCode),
        };
        httpRequestsTotal.inc(labels);
        httpRequestDurationSeconds.observe(labels, durationSeconds);
    });

    next();
};

/**
 * Express route handler exposing Prometheus-formatted metrics at GET /metrics.
 */
export async function metricsHandler(_req: Request, res: Response): Promise<void> {
    res.setHeader('Content-Type', metricsRegistry.contentType);
    res.send(await metricsRegistry.metrics());
}
```

#### Changes in `src/ats-service/src/server.ts`, `websocket/index.ts`, and `websocket/events.ts`
```diff
--- a/src/ats-service/src/server.ts
+++ b/src/ats-service/src/server.ts
@@ -7,15 +7,18 @@ import { jobsRouter } from './jobs.js';
 import { notificationsRouter } from './notifications.js';
 import { applicationsRouter, resumesRouter } from './applications.js';
 import { prisma } from './prisma.js';
+import { metricsHandler, metricsMiddleware } from './metrics.js';
 import { closeWebSocket, initWebSocket } from './websocket/index.js';
 const app = express();
 
 app.use(express.json());
+app.use(metricsMiddleware);
 const corsOrigin = process.env.CORS_ORIGIN;
 app.use(cors({
     origin: !corsOrigin || corsOrigin === '*' ? true : corsOrigin.split(',').map(o => o.trim()),
     credentials: true,
 }));
+app.get('/metrics', metricsHandler);
```

```diff
--- a/src/ats-service/src/websocket/index.ts
+++ b/src/ats-service/src/websocket/index.ts
@@ -1,5 +1,6 @@
 import type { Server as HttpServer } from 'node:http';
 import { Server } from 'socket.io';
+import { websocketConnectionsActive } from '../metrics.js';
 import { authenticateSocket, registerSocketHandlers } from './handlers.js';
...
     io.use(authenticateSocket);
-    io.on('connection', registerSocketHandlers);
+    io.on('connection', socket => {
+        websocketConnectionsActive.inc();
+        socket.on('disconnect', () => {
+            websocketConnectionsActive.dec();
+        });
+        registerSocketHandlers(socket);
+    });
...
     server.disconnectSockets(true);
+    websocketConnectionsActive.set(0);
```

```diff
--- a/src/ats-service/src/websocket/events.ts
+++ b/src/ats-service/src/websocket/events.ts
@@ -1,3 +1,4 @@
+import { websocketEventsTotal } from '../metrics.js';
 import { STAFF_ROOM, jobRoom, userRoom } from './handlers.js';
...
     for (let i = 1; i < rooms.length; i++) {
         target = target.to(rooms[i]);
     }
+    websocketEventsTotal.inc({ event: String(event) });
     target.emit(event, ...args);
 }
...
     if (payload.status === 'OPEN') {
+        websocketEventsTotal.inc({ event });
         io.emit(event, payload);
         return;
     }
```

#### `src/ats-service/test/metrics.test.ts`
```ts
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { metricsHandler, metricsMiddleware } from '../src/metrics.js';

describe('ATS Prometheus metrics (/metrics)', () => {
    let server: Server;
    let baseUrl: string;

    before(async () => {
        const app = express();
        app.use(metricsMiddleware);
        app.get('/api/ats/health', (_req, res) => {
            res.json({ status: 'ok' });
        });
        app.get('/metrics', metricsHandler);

        server = createServer(app);
        await new Promise<void>(resolve => {
            server.listen(0, '127.0.0.1', () => resolve());
        });
        const { port } = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close(err => (err ? reject(err) : resolve()));
        });
    });

    it('records HTTP request counters and exposes Prometheus metrics text', async () => {
        const healthRes = await fetch(`${baseUrl}/api/ats/health`);
        assert.equal(healthRes.status, 200);

        const metricsRes = await fetch(`${baseUrl}/metrics`);
        assert.equal(metricsRes.status, 200);
        const contentType = metricsRes.headers.get('content-type') ?? '';
        assert.match(contentType, /text\/plain/);

        const body = await metricsRes.text();
        assert.match(body, /ats_http_requests_total\{method="GET",route="\/api\/ats\/health",status_code="200"\}\s+1/);
        assert.match(body, /ats_http_request_duration_seconds_count/);
        assert.match(body, /ats_websocket_connections_active/);
    });
});
```

---

### B. Auth Service (`src/auth-service/`)

#### Why & How
* Spring Boot Actuator (`spring-boot-starter-actuator`) paired with Micrometer's Prometheus registry (`micrometer-registry-prometheus`) automatically exposes JVM heap/GC, MongoDB driver pool/command timings, Tomcat threads, and `http_server_requests_seconds_*` at `/actuator/prometheus`.
* Because NGINX only proxies `/api/auth/`, `/actuator/prometheus` stays strictly internal on `backend_net`.

#### `src/auth-service/pom.xml`
```xml
		<dependency>
			<groupId>org.springframework.boot</groupId>
			<artifactId>spring-boot-starter-actuator</artifactId>
		</dependency>
		<dependency>
			<groupId>io.micrometer</groupId>
			<artifactId>micrometer-registry-prometheus</artifactId>
		</dependency>
```

#### `src/auth-service/src/resources/application.yaml`
```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,prometheus
  endpoint:
    health:
      show-details: never
  metrics:
    tags:
      application: auth-service
```

---

### C. AI Worker (`src/ai-worker/`)

#### Why & How
* `prometheus-fastapi-instrumentator` exports FastAPI HTTP request counts, status codes, and latency histograms (`http_requests_total`, `http_request_duration_seconds_*`) at `/metrics` without exposing `/metrics` in OpenAPI docs.
* Custom `ai_evaluations_total{status=...}` and `ai_evaluation_duration_seconds` metrics track LLM parsing success/failure rates (`completed`, `empty_resume`, `invalid_path`, `not_found`, `failed`) and inference duration.

#### `src/ai-worker/requirements.txt`
```text
fastapi
uvicorn
pydantic
pdfplumber
openai
prometheus-fastapi-instrumentator
```

#### `src/ai-worker/main.py`
```python
import asyncio
from contextlib import asynccontextmanager
import os
from pathlib import Path
import time
import traceback
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from prometheus_client import Counter, Histogram
from prometheus_fastapi_instrumentator import Instrumentator
from pydantic import BaseModel
from pdfExtractor import extractPdf
from aiEvaluation import close_cloud_client, evaluate_candidate


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_cloud_client()


app = FastAPI(title="ATS AI Worker", lifespan=lifespan)

Instrumentator(excluded_handlers=["/metrics"]).instrument(app).expose(
    app, endpoint="/metrics", include_in_schema=False
)

AI_EVALUATIONS_TOTAL = Counter(
    "ai_evaluations_total",
    "Total candidate resume evaluations processed by outcome",
    ["status"],
)
AI_EVALUATION_DURATION = Histogram(
    "ai_evaluation_duration_seconds",
    "Time spent running LLM evaluation for a resume",
    buckets=(0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0, 60.0),
)

MAX_CONCURRENT_EVALUATIONS = int(os.getenv("MAX_CONCURRENT_EVALUATIONS", "10"))
evaluation_semaphore = asyncio.Semaphore(MAX_CONCURRENT_EVALUATIONS)


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "ai-worker"}


class ParseRequest(BaseModel):
    application_id: int
    resume_id: int
    file_path: str
    job_id: int
    job_title: str
    job_description: str
    required_skills: list[str] = []


@app.post("/parse")
async def parse_resume(data: ParseRequest):
    try:
        file_path = Path(data.file_path).resolve()
        upload_dir = os.getenv("RESUME_UPLOAD_DIR")
        if upload_dir and not file_path.is_relative_to(Path(upload_dir).resolve()):
            AI_EVALUATIONS_TOTAL.labels(status="invalid_path").inc()
            return JSONResponse(
                status_code=400,
                content={"error": "INVALID_RESUME_PATH", "message": "Resume must be in shared storage."},
            )

        extracted_text = await asyncio.to_thread(extractPdf, str(file_path))

        if not extracted_text or not extracted_text.strip():
            AI_EVALUATIONS_TOTAL.labels(status="empty_resume").inc()
            return JSONResponse(
                status_code=422,
                content={
                    "error": "EMPTY_RESUME_TEXT",
                    "message": "No extractable text was found in the PDF resume.",
                },
            )

        async with evaluation_semaphore:
            start = time.perf_counter()
            evaluation = await evaluate_candidate(
                resume_text=extracted_text,
                job_title=data.job_title,
                job_description=data.job_description,
                required_skills=data.required_skills,
            )
            AI_EVALUATION_DURATION.observe(time.perf_counter() - start)

        AI_EVALUATIONS_TOTAL.labels(status="completed").inc()
        return {
            "status": "COMPLETED",
            "application_id": data.application_id,
            "resume_id": data.resume_id,
            "job_title": data.job_title,
            "extracted_text": extracted_text.replace("\x00", ""),
            "evaluation": evaluation,
        }

    except FileNotFoundError:
        AI_EVALUATIONS_TOTAL.labels(status="not_found").inc()
        return JSONResponse(
            status_code=404,
            content={
                "error": "RESUME_NOT_FOUND",
                "message": f"Resume PDF not found at path: {data.file_path}",
            },
        )
    except Exception as exc:
        AI_EVALUATIONS_TOTAL.labels(status="failed").inc()
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "error": type(exc).__name__,
                "message": str(exc),
            },
        )
```

---

### D. Prometheus & Grafana Configs (`src/monitoring/`)

#### `src/monitoring/prometheus/prometheus.yml`
```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ['localhost:9090']

  - job_name: ats-api
    metrics_path: /metrics
    static_configs:
      - targets: ['ats-api:3000']

  - job_name: auth-api
    metrics_path: /actuator/prometheus
    static_configs:
      - targets: ['auth-api:8080']

  - job_name: ai-worker
    metrics_path: /metrics
    static_configs:
      - targets: ['ai-worker:8000']
```

#### `src/monitoring/grafana/provisioning/datasources/prometheus.yml`
```yaml
apiVersion: 1

datasources:
  - name: Prometheus
    uid: prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    editable: false
```

#### `src/monitoring/grafana/provisioning/dashboards/dashboards.yml`
```yaml
apiVersion: 1

providers:
  - name: ATS Monitoring
    orgId: 1
    folder: ATS
    type: file
    disableDeletion: false
    updateIntervalSeconds: 30
    options:
      path: /var/lib/grafana/dashboards
      foldersFromFilesStructure: false
```

#### Dashboard Panels in `src/monitoring/grafana/dashboards/ats-overview.json`
| Panel | Metric / PromQL Expression |
| :--- | :--- |
| Core ATS API (`ats-api`) | `up{job="ats-api"}` |
| Auth Service (`auth-api`) | `up{job="auth-api"}` |
| AI Worker (`ai-worker`) | `up{job="ai-worker"}` |
| Active WebSocket Connections | `ats_websocket_connections_active` |
| HTTP Request Rate by Microservice | `sum(rate(ats_http_requests_total[1m]))`, `sum(rate(http_server_requests_seconds_count[1m]))`, `sum(rate(http_requests_total[1m]))` |
| HTTP 5xx Error Rate | `sum(rate(ats_http_requests_total{status_code=~"5.."}[1m])) or vector(0)`, `sum(rate(http_server_requests_seconds_count{status=~"5.."}[1m])) or vector(0)`, `sum(rate(http_requests_total{status=~"5.."}[1m])) or vector(0)` |
| API Latency (P95) | `histogram_quantile(0.95, sum by (le) (rate(ats_http_request_duration_seconds_bucket[5m])))`, `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))` |
| WebSocket Broadcast Events / sec | `sum by (event) (rate(ats_websocket_events_total[1m]))` |
| AI Worker Evaluations (Last 1h) | `sum by (status) (increase(ai_evaluations_total[1h]))` |
| Service Memory Usage | `process_resident_memory_bytes{job=~"ats-api|ai-worker"}`, `sum(jvm_memory_used_bytes{job="auth-api",area="heap"})` |

---

### E. Docker Compose, NGINX & Environment (`docker-compose.yml`, `nginx.conf`, `.env.example`)

```diff
--- a/src/nginx/nginx.conf
+++ b/src/nginx/nginx.conf
@@ -48,6 +48,18 @@ http {
             proxy_set_header X-Real-IP $remote_addr;
         }
 
+        # Monitoring Dashboards (Grafana)
+        location /grafana/ {
+            proxy_pass http://grafana:3001;
+            proxy_http_version 1.1;
+            proxy_set_header Upgrade $http_upgrade;
+            proxy_set_header Connection "upgrade";
+            proxy_set_header Host $host;
+            proxy_set_header X-Real-IP $remote_addr;
+            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
+            proxy_set_header X-Forwarded-Proto $scheme;
+        }
```

```diff
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -20,6 +20,7 @@ services:
       - auth-api
       - ats-api
       - adminer
+      - grafana
...
+  prometheus:
+    image: prom/prometheus:latest
+    container_name: prometheus
+    restart: always
+    logging: *default-logging
+    command:
+      - "--config.file=/etc/prometheus/prometheus.yml"
+      - "--storage.tsdb.path=/prometheus"
+      - "--storage.tsdb.retention.time=7d"
+    volumes:
+      - ./src/monitoring/prometheus/prometheus.yml:/etc/prometheus/prometheus.yml:ro
+      - prometheus_data:/prometheus
+    networks:
+      - backend_net
+    depends_on:
+      - ats-api
+      - auth-api
+      - ai-worker
+    deploy:
+      resources:
+        limits:
+          memory: 256M
+          cpus: "0.50"
+
+  grafana:
+    image: grafana/grafana-oss:latest
+    container_name: grafana
+    restart: always
+    logging: *default-logging
+    environment:
+      GF_SERVER_HTTP_PORT: "3001"
+      GF_SERVER_ROOT_URL: https://localhost/grafana/
+      GF_SERVER_SERVE_FROM_SUB_PATH: "true"
+      GF_SECURITY_ADMIN_USER: ${GF_SECURITY_ADMIN_USER:-admin}
+      GF_SECURITY_ADMIN_PASSWORD: ${GF_SECURITY_ADMIN_PASSWORD:-admin}
+      GF_USERS_ALLOW_SIGN_UP: "false"
+    volumes:
+      - grafana_data:/var/lib/grafana
+      - ./src/monitoring/grafana/provisioning:/etc/grafana/provisioning:ro
+      - ./src/monitoring/grafana/dashboards:/var/lib/grafana/dashboards:ro
+    networks:
+      - frontend_net
+      - backend_net
+    depends_on:
+      - prometheus
+    deploy:
+      resources:
+        limits:
+          memory: 256M
+          cpus: "0.50"
...
 volumes:
   auth_data:
   ats_data:
   resume_uploads:
+  prometheus_data:
+  grafana_data:
```

```diff
--- a/.env.example
+++ b/.env.example
+# ---------------------------------
+# Monitoring (Grafana)
+# ---------------------------------
+GF_SECURITY_ADMIN_USER=admin
+GF_SECURITY_ADMIN_PASSWORD=grafanaPassword123
```

---

## 4. Verification & Usage

### Tests & Checks Passed
* **Image builds (`docker compose build ats-api auth-api ai-worker nginx`):** All 4 images built with exit code `0`.
* **ATS automated tests (`test/websocket.test.ts` + `test/metrics.test.ts`):** **6 passed, 0 failed** (covering `/metrics` counters/histograms/gauges plus WebSocket auth, RBAC, and broadcasts).
* **Live Prometheus scrape targets (`/api/v1/targets`):** All 4 targets reported **`"health":"up"`** with empty `lastError`:
  * `http://ats-api:3000/metrics`
  * `http://auth-api:8080/actuator/prometheus`
  * `http://ai-worker:8000/metrics`
  * `http://localhost:9090/metrics`
* **Live Grafana over HTTPS (`https://localhost/grafana/`):**
  * `/grafana/api/health` returned `{"database": "ok", "version": "13.0.2"}`.
  * Provisioned `Prometheus` datasource (`uid: prometheus`) queried `up` across all 4 targets via `/grafana/api/datasources/proxy/uid/prometheus/api/v1/query?query=up` and returned `"1"` for each service.
  * Provisioned dashboard **ATS Microservices Overview** (`uid: ats-overview`) loaded at `/grafana/d/ats-overview/ats-microservices-overview`.
* **Security isolation:** `https://localhost/metrics` and `https://localhost/actuator/prometheus` both returned `HTTP 404` externally via NGINX.

### Accessing Grafana
1. Open **`https://localhost/grafana/`** in the browser.
2. Sign in with `GF_SECURITY_ADMIN_USER` / `GF_SECURITY_ADMIN_PASSWORD` from `.env` (defaults in `.env.example`: `admin` / `grafanaPassword123`).
3. Open **Dashboards → ATS → ATS Microservices Overview**.

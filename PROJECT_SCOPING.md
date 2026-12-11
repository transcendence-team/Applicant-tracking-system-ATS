# Enterprise Applicant Tracking System (ATS) - Project Scoping Document

Some feature descriptions are ai generated and are subject to change in the future.

## 1. Project Description
This project is an Enterprise Applicant Tracking System (ATS) designed to streamline the hiring process. It provides a centralized platform where HR can manage job applications through a real-time Kanban pipeline, utilizing an LLM system interface to parse, validate, and summarize candidate resumes against job requirements.

## 2. Mandatory Baselines (Critical for Evaluation)
* **HTTPS Enforcement:** All connections from the browser to the backend must be encrypted via HTTPS using TLS certificates configured in the NGINX reverse proxy (`:443 HTTPS / WSS`).
* **Legal Documentation:** Privacy Policy and Terms of Service pages must be fully accessible and populated with relevant content regarding candidate data privacy and GDPR compliance.
* **Database Schema:** A clear, documented database schema with well-defined relations for Jobs, Applications, and Audit Logs in PostgreSQL, alongside Users and Roles in MongoDB.
* **Concurrent Multi-User Handling:** The system must handle multiple HR agents updating the Kanban board simultaneously without race conditions or data corruption.

## 3. Core Project Scope & Modules
**Active Target Points: 20 (6 Major Modules, 8 Minor Modules — 19 Required for 125/100 + 1 Buffer Point)**

### Core Web & Interaction (10 Points)
* **Web Frameworks (Major - 2pts):** Utilizing frameworks on both frontend and backend: Next.js (React) for the Frontend UI (`UI`), Java (Spring Boot) for the IAM Auth Service (`IAM`), and Node.js (Express) for the Core ATS Service (`ATS`).
* **Real-time Features (Major - 2pts):** Integrated Real-Time WebSocket Server (Socket.io inside `ats-api`) routed via NGINX (`/api/ats/ws`). Internal event triggers from the Core ATS broadcast live applicant and Kanban card updates to all active HR agents without a page refresh.
* **Use an ORM / ODM for the Database (Minor - 1pt):** Utilizing **Spring Data MongoDB** in the Java Spring Boot Auth Service to manage Users and Roles, and an ORM (Prisma) in the Node.js Core ATS Service for type-safe relational database management.
* **Server-Side Rendering (Minor - 1pt):** Leveraging Next.js SSR on the Frontend UI for the public-facing "Job Board" pages (`GET /`) to ensure fast load times and SEO optimization.
* **File Upload (Minor - 1pt):** A secure upload zone for candidates to submit PDF resumes via Core ATS, featuring client-side React validation and server-side file type/size validation before dispatching to the AI parser.
* **Advanced Search (Minor - 1pt):** A search interface with drop-down filters (skill, date applied, status) and pagination to navigate high volumes of applicants.
* **Reusable Components (Minor - 1pt):** A custom-made design system comprising at least 10 reusable UI components (buttons, modals, Kanban cards, dropdowns, badges, inputs) following a strict color palette and typography ruleset.
* **Notification System (Minor - 1pt):** Triggering real-time in-app alerts (via `ats-api` WebSockets) to candidates and HR agents when an application stage updates (e.g., "Interview" or "Rejected").

### User & Access Management (4 Points)
* **Advanced Permissions System (Major - 2pts):** Strict Role-Based Access Control (RBAC) managed by the Spring Boot IAM Auth Service (`POST /api/auth/*`). Candidates view their own status, HR staff interact with the Kanban pipeline, and Admins manage users and roles.
* **Remote Authentication with OAuth 2.0 (Minor - 1pt):** Sign-in and automatic account provisioning via 42 Intra OAuth 2.0 (`GET /api/auth/oauth/42` & `POST /api/auth/oauth/42`), issuing standard RS256 JWT sessions.
* **Activity Dashboard (Minor - 1pt):** An analytics view displaying user activity insights, application volumes, and system interactions.

### AI Integration (2 Points)
* **LLM System Interface (Major - 2pts):** Core ATS communicates with the isolated AI Worker Service (Python / FastAPI) over `backend_net` via an OpenAI-compatible cloud LLM API (Groq). It extracts structured resume evaluations and skill matches against job postings and provides a rate-limited, streaming LLM text-generation interface driven by user input with graceful error handling.

### DevOps & Infrastructure (4 Points)
* **Backend as Microservices (Major - 2pts):** The architecture is split into loosely coupled, containerized services partitioned across two isolated Docker networks:
  * `frontend_net`: NGINX API Gateway, Frontend UI (`UI`), IAM Auth Service (`IAM`), and Core ATS Service with integrated WebSockets (`ATS`).
  * `backend_net`: AI Worker Service (`AI`), PostgreSQL Database (`ats_db`), and MongoDB Database (`auth_db`).
* **Monitoring System (Major - 2pts):** Prometheus collecting internal metrics from the microservices, visualized through a Grafana dashboard displaying real-time server health and API load.

## 4. Potential Fallback Modules (Extra Points)

* **Public API (Major - 2pts):** A documented, rate-limited public API secured via API keys.
* **Multiple Languages (Minor - 1pt):** Implementation of an i18n system supporting English, French, and Arabic, complete with a frontend language switcher.
* **Right-to-Left Support (Minor - 1pt):** Complete layout mirroring and UI adjustments for Arabic (RTL), integrated seamlessly with the language switcher.
* **Data Export and Import (Minor - 1pt):** A button on the HR dashboard allowing them to export the current pipeline of applicants to a CSV file.
* **GDPR Compliance Features (Minor - 1pt):** Allowing candidates to hit a button on their profile to download all their stored data, or permanently delete their account and resume from the database.

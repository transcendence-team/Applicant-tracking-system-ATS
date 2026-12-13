# Application & Kanban Data Operations

The current `dev` branch supports listing, viewing, submitting, withdrawing, and moving applications. Applicants see their own applications. HR and admins can manage the pipeline. PostgreSQL prevents duplicate applications, and Kanban moves update the row only when the supplied version matches. A stale move returns `409 VERSION_CONFLICT`.

Successful changes save status history, notifications, and audit and activity entries together. The API broadcasts the events after commit. See the [ATS API reference](docs/backend/ats-service-api.md) for routes and request bodies.

The ATS integration suite passed application submission and withdrawal, duplicate protection, version conflicts, visibility checks, and Socket.IO delivery on this branch.

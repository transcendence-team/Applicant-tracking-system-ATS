# Application & Kanban Data Operations

## API

All routes require an ATS bearer token.

| Method and route | Behavior |
| --- | --- |
| `GET /api/ats/applications` | Lists the caller's applications for applicants and all applications for HR and admins. Supports `page`, `limit`, `jobId`, and `statusId`. Returns `items`, `total`, `page`, and `limit`. |
| `POST /api/ats/applications` | Accepts `jobId`, `resumeId`, and optional `coverLetter` from applicants. Records the initial Applied status and triggers the existing background resume analysis. PostgreSQL enforces one application per applicant and job, including after withdrawal. Duplicate submissions return `409 ALREADY_APPLIED`. |
| `GET /api/ats/applications/:id` | Returns the application, job summary, resume metadata, and chronological status history. Applicants can read their own applications. HR and admins can also see internal history comments and who recorded each change. |
| `POST /api/ats/applications/:id/withdraw` | Lets an applicant withdraw their own application from a nonterminal column. Accepts an optional `version` from the last read. |
| `PATCH /api/ats/applications/:id/status` | Accepts `statusId`, `version`, and optional `comment` from HR and admins. The Withdrawn column is reserved for applicant withdrawal. |

The version in a successful write response increments by one. Send that version with the next Kanban move. If another request has moved the application, the conditional PostgreSQL update returns `409 VERSION_CONFLICT`. Reload the application before submitting another move.

## History, notifications, and events

Application creation records the initial status, sends an application receipt to the applicant, and notifies the job creator and assigned recruiters. Moves notify the applicant. Withdrawals notify the applicant, job creator, and assigned recruiters. Recipients are deduplicated.

Each mutation saves the application, status history, and notifications in one PostgreSQL transaction. Once it commits, the API publishes `application:created` and `application:withdrawn` through `emitApplicationEvent`, `application:moved` through `emitApplicationMoved`, and `notification:new` through `emitNotification`.

The implementation is in `src/ats-service`. It uses the existing PostgreSQL schema and migration.

## Verification

- Exercised all five routes through the production Express entry point with a freshly migrated PostgreSQL database, signed JWTs, and Socket.IO clients. Verified applicant ownership, HR/admin access, pagination, filters, validation, and notification recipients.
- Ran two simultaneous submissions and verified one application, one AI analysis, and a duplicate conflict. Held a row lock until two staff moves were waiting on their updates and verified that one move committed while the other returned `409 VERSION_CONFLICT`.
- Forced a notification write to fail and verified that the move and history rolled back with no move event. Verified withdrawal, stale withdrawal versions, rejected repeat withdrawals, and applicant privacy.
- Verified the existing background analysis using a deterministic HTTP worker fixture. TypeScript checks passed, and the temporary integration script was removed.

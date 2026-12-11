# Skills, Recruiters & Activity Analytics APIs

All routes below are under `/api/ats`.

| Route | Behavior |
| --- | --- |
| `GET /skills` | Lists the skill catalog for authenticated users (applicants, HR, and admins). Supports `page` and `limit`. |
| `GET /jobs/:id/skills` | Lists skills attached to the job. Public callers can see open jobs, and HR and admins can see all jobs. |
| `POST /jobs/:id/skills` | Attaches a catalog skill using `skillId`, optional `isRequired`, and optional `importance`. |
| `PATCH /jobs/:id/skills/:skillId` | Updates `isRequired` or `importance`. Send null to clear importance. |
| `DELETE /jobs/:id/skills/:skillId` | Removes the skill from the job while keeping it in the catalog. |
| `GET /analytics` | Returns HR and admin application totals, active and terminal counts, pipeline counts in Kanban order, counts by job, and activity counts by event type. An optional `jobId` filters the report. |

Job and job skill writes are allowed for all HR and admin users, and duplicate links return `409`.

Job creation, edits and deletion, skill changes, recruiter assignments and removals, and application creation, moves and withdrawals write matching `AuditLog` and `ActivityEvent` rows in the same transaction as the change. Recruiter notifications are stored in that transaction and broadcast after commit. Application counts include existing data. Activity counts reflect events recorded since logging was added.

Implementation changes are in `src/ats-service` and use the existing database schema.

## Verification

The integration test passed against a fresh PostgreSQL database, the production Express entry point, and real Socket.IO connections. It covered skill permissions and edits, recruiter role and active-state validation, concurrent duplicate requests, private notification delivery, and global and per-job pipeline counts. A forced activity write failure confirmed that the assignment, notification, and audit changes rolled back together. Auth and AI responses used deterministic fixtures. TypeScript checks passed, and the temporary integration script was removed.

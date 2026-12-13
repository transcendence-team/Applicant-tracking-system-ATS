# Skills, Recruiters & Activity Analytics APIs

The current `dev` branch includes the skill catalog, job-skill management, audit and activity recording, and `GET /api/ats/analytics`. The analytics response has application totals, counts by pipeline stage, and counts by activity type. It accepts an optional `jobId`.

The new branch restores the recruiter routes in the current ATS router layout:

| Route | Behavior |
| --- | --- |
| `GET /api/ats/jobs/:id/recruiters` | Lists assignments for the job. |
| `POST /api/ats/jobs/:id/recruiters` | Assigns the active HR account identified by `userId`. Duplicate assignments return `409 JOB_RECRUITER_EXISTS`. |
| `DELETE /api/ats/jobs/:id/recruiters/:userId` | Removes the assignment. |

These routes use the current `dev` job permissions for HR and admins. Before an assignment, ATS verifies the account through the existing auth service. Set `AUTH_API_URL` in the ATS environment for a local auth server. The default is `http://auth-api:8080`, the Compose service address.

Assignment, notification, audit, and activity records are written in one transaction. The recruiter receives the `JOB_ASSIGNED` notification over Socket.IO after commit. Removing an assignment records both an audit log and an activity event.

Implementation changes are in `src/ats-service`.

The PostgreSQL 18 integration checks covered job skills and pipeline counts, recruiter authorization and account validation, concurrent duplicate assignments, private Socket.IO delivery to two tabs, audit and activity records, and rollback when logging failed. The auth lookup used a deterministic HTTP fixture. TypeScript and all 16 existing ATS tests passed. The temporary recruiter test was removed after verification.

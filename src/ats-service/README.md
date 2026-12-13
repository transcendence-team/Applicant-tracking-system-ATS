# ATS job postings

Added job posting CRUD to the Express service with the existing Prisma job model and RS256 JWT middleware. The ATS service generates its client from the shared PostgreSQL schema mounted read-only in `docker-compose.yml` and keeps the generated client in the container.
| Method | Route | Access |
| --- | --- | --- |
| GET | `/api/ats/jobs?page=1&limit=20` | Public open jobs. HR and admins can also read drafts, closed and archived jobs. |
| GET | `/api/ats/jobs/:id` | Same visibility as the list route. |
| POST | `/api/ats/jobs` | HR or admin JWT. Returns 201. |
| PATCH | `/api/ats/jobs/:id` | Job creator with an HR JWT, or an admin. Returns the updated job. |
| DELETE | `/api/ats/jobs/:id` | Job creator with an HR JWT, or an admin. Returns 204. Jobs with applications return 409 and can be archived with PATCH. |

Send the Auth access token in `Authorization: Bearer <token>` and JSON bodies with `Content-Type: application/json`. Create requires a `title` and a `workArrangement` of `HYBRID` or `ON_SITE`. Status defaults to `DRAFT`. Existing postings have a null arrangement until set by HR or an admin. Optional fields are `description`, `location`, `employmentType`, `status`, `salaryMin`, `salaryMax`, `publishedAt` and `deadline`. Dates use ISO 8601 timestamps with a timezone. PATCH accepts a nonempty subset of the same fields. The JWT supplies `createdBy`.

From the repository root, with the ATS database schema applied and `DATABASE_URL` and `JWT_PUBLIC_KEY` configured:

```powershell
docker compose up -d --build ats-api
```

The API is available to the existing gateway. For a local Node.js 22 run, install dependencies in `src/ats-service`, set `DATABASE_URL` and `JWT_PUBLIC_KEY` in that shell, then run `npm run prisma:generate` followed by `npm run dev`.

Both `GET /api/ats/jobs` and `GET /api/ats/applications` accept `skillId`,
`location` (case-insensitive substring), `employmentType`, `status`,
`dateFrom`, and `dateTo`. Filters combine with pagination and the caller's
access rules. The applications endpoint matches skill, location, and employment
type against the related job, and accepts `jobId` and `statusId` as well.

For jobs, `status` takes a job status such as `OPEN` and dates match job creation.
For applications, `status` takes a case-insensitive stage name such as `Screening`
and dates match submission time. Date-only bounds include the full UTC calendar
day. Timestamp bounds are inclusive and must include a timezone.

Run `npm test` from `src/ats-service`. The search API tests use
loopback HTTP and mock the Prisma queries, so they require no running database.

### Files, notifications, and analytics

- `POST /api/ats/avatars` accepts one PNG, JPEG, or WebP in the multipart
  `file` field (up to 5 MiB). `GET` and `DELETE` at the same path serve or
  remove the authenticated user's avatar.
- `DELETE /api/ats/resumes/:id` is available to the owner or an admin.
  It hides the resume, unlinks its file, and preserves the application record.
  A resume being processed returns `409 RESUME_IN_USE`.
- `DELETE /api/ats/notifications/:id` deletes a notification owned by the
  caller and emits `notification:deleted` to their connected sessions.
- `GET /api/ats/analytics?days=30&jobId=123` gives HR and admins daily UTC
  application counts, pipeline counts, recent activity, and a summary of stored
  evaluations. `jobId` is optional and `days` accepts 1–90.
- `GET /api/auth/stats?days=30` gives HR and admins aggregate account counts
  by role and account status, and counts of recently registered and signed-in users.

Both search endpoints support `q`, `skill` (exact skill name, case-insensitive),
`sortBy`, and `order=asc|desc`, and return `totalPages`. Jobs accept
`salaryMin` and `salaryMax` bounds and sorting by `createdAt`, `salaryMin`,
`salaryMax`, `deadline`, or `title`. Applications accept sorting by
`appliedAt` or `updatedAt`. HR and admins can filter applications by the latest
stored `recommendation`. Omitting sorting parameters keeps newest IDs first.

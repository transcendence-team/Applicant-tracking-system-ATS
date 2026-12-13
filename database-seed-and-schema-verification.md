# Database Seed & Schema Verification

The current `dev` branch runs `prisma:seed` through npm's `predev` hook after migrations. It seeds seven Kanban statuses and twelve starter skills. `GET /api/ats/statuses` returns columns by position, then ID. The branch uses the migration history and constraints from `dev`.

See the [database reference](docs/backend/database-and-prisma.md) for schema and startup details.

All three migrations applied on fresh PostgreSQL 18. Startup reran the seed, and the database still contained seven statuses and twelve starter skills. Prisma reported no schema drift.

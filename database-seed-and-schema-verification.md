# Database Seed & Schema Verification

## What changed

- `npm run prisma:seed` in `src/ats-service` copies the canonical seed from the configured schema directory into the service's generated Prisma workspace. This allows the seed to resolve the ATS service's dependencies and generated client. The same command works with the repository schema directory and with the read-only schema mount used by Compose.
- ATS startup runs the seed through npm's `predev` lifecycle hook. Compose already generates Prisma and applies migrations before calling `npm run dev`. If seeding fails, npm stops before Express begins listening.
- The seed writes the seven statuses and twelve starter skills in one transaction. Running it again restores the configured positions and terminal flags, keeps status IDs stable, and preserves existing skills.
- `GET /api/ats/statuses` returns a JSON array of columns with `id`, `name`, `position`, and `isTerminal`. It sorts by position, using ID to break ties.

The seeded board order is Applied, Screening, Interview, Offer, Hired, Rejected, and Withdrawn. Hired, Rejected, and Withdrawn are terminal.

For a local ATS run against an empty database, set `DATABASE_URL` in the service environment, then run these commands from `src/ats-service`.

```sh
npm run prisma:generate
npm run prisma:migrate:deploy
npm run dev
```

## Verification

Applied the migration to a fresh local PostgreSQL 19 database and started the production Express entry point with a read-only schema directory. Startup seeded the seven statuses and twelve starter skills before the first HTTP request. The Docker Compose configuration also passed validation.

- The statuses endpoint returned all seven columns in order with the expected terminal flags. Reseeding from both schema locations kept IDs stable, restored a modified board position and terminal flag, and preserved a custom skill.
- All 22 declared indexes were valid and ready with the expected columns and uniqueness. Duplicate inserts were rejected for the four domain uniqueness rules and both composite primary keys. An invalid foreign key was also rejected.
- Prisma reported no drift between the migrated database and the schema. The temporary verification script was removed after testing.

Implementation changes were limited to `src/ats-service` and `src/postgres/ats-db`. This ticket summary is at the repository root.

# Database

CivicSignal uses PostgreSQL with PostGIS. The Compose service and persistent database volume are defined in the repository's `docker-compose.yml`.

Schema changes are TypeORM migrations in [`backend/api/src/migrations`](../backend/api/src/migrations). They stay with the API because the API compiles, applies, and tracks them at startup. Back up a database before applying schema changes; this project does not provide a production rollback plan.

For local setup and migration commands, see the [deployment guide](../docs/operations/DEPLOYMENT_GUIDE.md) and [database design](../docs/architecture/DATABASE_DESIGN.md).

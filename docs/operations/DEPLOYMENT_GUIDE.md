# Deployment and local operations

## Supported local path

Use Docker Compose for the complete local stack. Windows setup is described in [README.md](../README.md). Compose includes PostGIS, FastAPI, NestJS, a static Nginx-served Vite build and Mailpit. Local service ports are bound to loopback. Persistent named volumes store the database, uploaded files and downloaded model.

### First run

1. Start Docker Desktop and wait for the engine to be ready.
2. Run `.\scripts\setup.ps1`; it writes random local secrets to `.env` if needed and validates Compose configuration.
3. Run `.\scripts\start.ps1`; images build, the API waits for database health and migrations run on API startup.
4. Run `.\scripts\health.ps1`, provision the first administrator with `.\scripts\provision-admin.ps1`, and optionally seed clearly marked demo records with `.\scripts\seed-demo.ps1`.
5. Open the web app at `http://localhost:5173`, API documentation at `http://localhost:3000/api/docs`, and Mailpit at `http://localhost:8025`.

`.\scripts\stop.ps1` stops containers but keeps data volumes. Do not remove `postgres-data` or the upload volume unless intentionally discarding the local installation. Avoid printing, committing or sharing `.env`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose database credentials |
| `POSTGRES_HOST_PORT` | Loopback port for local access to Compose Postgres; defaults to `5433` |
| `DATABASE_URL` | API database URL; host is `postgres` inside Compose |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Separate signing secrets |
| `COOKIE_SECURE` | Set `true` behind HTTPS |
| `WEB_ORIGIN` | Comma-separated allowed credentialed browser origins |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | Internal AI endpoint and shared service secret |
| `AI_MODEL_NAME`, `AI_MODEL_CACHE` | Local embedding model and cache location |
| `UPLOAD_DIR` | Persistent protected upload directory |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_FROM` | SMTP delivery; Compose uses Mailpit |
| `VITE_API_URL`, `VITE_MAP_STYLE_URL` | Web build-time API endpoint and optional map style override |

Build-time Vite variables are embedded into static assets when the web image is built. Use an API URL reachable from the user's browser. Never put private credentials in a `VITE_` variable.

## Production readiness boundary

The provided Compose topology is for a single-machine local demonstration. Before exposing an instance, add HTTPS termination, managed secret injection, database and upload backups, log retention controls, host firewalls, monitoring/alerts, a persistent shared throttling store for replicas, a production email provider, model cache handling, and an explicit municipal data retention and support policy. Review the public map/style provider terms and availability for the target use. Run migrations as a controlled release step with backups. This repository does not claim production certification or a deployment SLA.

## Manual development

The API and web can run on the host after `npm ci`; PostgreSQL/PostGIS remains required for API routes. With Docker Desktop available, run setup and start only the database and local mail inbox:

```powershell
.\scripts\setup.ps1
docker compose up -d postgres mailpit
```

In each host-service PowerShell window, load Compose credentials while changing the internal `postgres` hostname to the published local port:

```powershell
. .\scripts\load-host-dev-env.ps1
```

The script uses `POSTGRES_HOST_PORT` (default `5433`) for the database and points host-run API mail at the published Mailpit SMTP port `1025`. Both `localhost:5173` and `127.0.0.1:5173` are allowed as browser origins.

Then run these commands in three separate windows:

```powershell
# AI window
backend/ai-service/.venv/Scripts/Activate.ps1
uvicorn app.main:app --app-dir backend/ai-service --host 127.0.0.1 --port 8000
```

```powershell
# API window
npm run dev:api
```

```powershell
# Web window
npm --workspace @civicsignal/web run dev -- --host 127.0.0.1
```

The API applies the migration on startup. For a local PostGIS installation instead of the Compose database, edit `DATABASE_URL` in the current shell after loading host settings. Run the administrator provisioning script after the API has migrated the database. A local Python environment can run image tests without database services. See [TEST_REPORT.md](../project/TEST_REPORT.md) for what was verifiable in the authoring environment.

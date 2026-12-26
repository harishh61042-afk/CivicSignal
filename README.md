# CivicSignal

CivicSignal is a locally runnable public issue reporting and municipal response coordination project. Citizens can submit a location, description and photos; administrators can review, assign and track reports; field workers can record work progress and completion evidence. Text and image analysis provides review signals. Municipal decisions remain with people.

## Features

- Citizen registration, login, profile and password recovery with HttpOnly JWT session cookies.
- Complaint intake with coordinate entry or MapLibre location selection, image validation and upload progress.
- Sentence Transformer category suggestions and similarity embeddings, plus OpenCV image quality checks and perceptual hashes.
- Geospatial nearby search and suggested duplicate queue using PostGIS distance, text similarity, optional image similarity and time.
- Explainable priority scores, reviewed category corrections, duplicate linking and reopening, worker recommendations and assignments.
- Complaint history, worker progress/evidence, citizen notifications and feedback.
- Database-backed dashboards, filters and CSV exports, administrator audit log and data deletion request review.
- Graceful AI fallback: reports can be submitted to manual review while AI is unavailable.

### CivicSignal 2.0 additions

- Admin PostGIS issue hotspots and persisted SLA response targets, deadlines, escalations and extensions.
- Proximity-based field-worker task ordering, with straight-line distances clearly distinguished from road navigation.
- Resolution-image SHA-256 integrity metadata, duplicate-image signals and a human-reviewed before/after comparison.
- English, Telugu and Hindi navigation/report-entry translations, saved language preference and optional local voice transcription.
- Installable app shell with account-scoped offline report drafts and idempotent retry after reconnect.
- Authorized complaint conversations and five-second polled server-sent status events.
- Public transparency aggregates that suppress groups smaller than five and use one-kilometre map cells.
- Predictive maintenance summaries only when 48 months of report history support them; otherwise the app shows an insufficient-data state.
- A shared accessible scroll-to-top control.

See the [feature report](docs/project/FEATURE_REPORT.md), [security policy](SECURITY.md), [performance report](docs/project/PERFORMANCE_REPORT.md), and [demonstration guide](docs/guides/DEMONSTRATION_GUIDE.md) for behavior, limits and verification. Forecasts use complaint counts as a planning proxy, not confirmed asset failures. SLA values are demonstration settings, not official service commitments.

See the [documentation index](docs/README.md) for architecture, guides, operations, and project reports.

## Run locally on Windows with Docker Desktop

Requirements: Docker Desktop with the Compose v2 plugin, PowerShell 7 or Windows PowerShell, and a browser. The compose stack downloads the service images and the AI model on first start; the first AI startup takes longer and needs internet access. Services bind to localhost.

```powershell
.\scripts\setup.ps1
.\scripts\start.ps1
.\scripts\health.ps1
.\scripts\provision-admin.ps1
```

Setup creates a root `.env` with random development secrets if one does not exist. It does not overwrite an existing `.env`. Start builds and launches the containers. The API runs its database migration automatically once PostgreSQL is healthy. Health checks report each local service.

Provision an administrator once after the stack starts. The script prompts for email, name and a hidden strong password; it does not print the password or change an existing account role. Public registration only creates citizen accounts. To create clearly marked sample citizens, workers, departments, assignments and reports, optionally run:

```powershell
.\scripts\seed-demo.ps1
```

The seed script prompts for a hidden password shared by the demonstration citizen and worker accounts. It is development-only, refuses an existing demo seed, and marks reports `[DEMO]` with `manual_review` because those pre-seeded records were not analyzed by AI. Submit a fresh report to demonstrate live AI inference.

Open:

| Service | Local address |
| --- | --- |
| CivicSignal web app | <http://localhost:5173> |
| API health | <http://localhost:3000/api/v1/health> |
| AI health through API | <http://localhost:3000/api/v1/health/ai> |
| Swagger / OpenAPI UI | <http://localhost:3000/api/docs> |
| Mailpit development inbox | <http://localhost:8025> |

In the current workspace, the Vite dev server uses port 5173 and the production preview uses port 5174. A fresh `.env` uses 5173 for the Compose web image; set `WEB_HOST_PORT` and add that origin to `WEB_ORIGIN` if both servers need to run at the same time. The current Docker web image needs a rebuild after npm registry access is available; the local build and preview are already current. To switch the 5174 preview to Compose later, stop the preview process first, then run `docker compose up --build -d`.

The Compose database is available to local tools on `127.0.0.1:5433` by default (`POSTGRES_HOST_PORT` can change the host port). Its database name and credentials are in the generated `.env`; keep that file private. `.\scripts\stop.ps1` stops containers and preserves named database, upload and model-cache volumes. The first start after source changes rebuilds images. If a Vite dev server already uses port 5173, either keep that server with the Compose API/database services, or set `WEB_HOST_PORT=5174` and add `http://localhost:5174,http://127.0.0.1:5174` to `WEB_ORIGIN` in the ignored local `.env` before starting the Compose web container.

## Developer commands

Install Node dependencies with `npm ci`. The standard checks are:

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e:install
npm run test:e2e
```

Public browser smoke tests use Vite only and do not require database services. To exercise AI image processing and real local embeddings, create and activate the Python environment:

```powershell
py -3.13 -m venv backend/ai-service/.venv
backend/ai-service/.venv/Scripts/Activate.ps1
python -m pip install -r backend/ai-service/requirements-dev.txt
python -m ruff check backend/ai-service/app backend/ai-service/tests
python -m pytest backend/ai-service/tests
$env:RUN_MODEL_TESTS = '1'
python -m pytest backend/ai-service/tests
```

The environment variable on the last run opts into downloading and invoking the actual sentence embedding model. The first run requires internet access. Detailed results and environment limits are recorded in [TEST_REPORT.md](docs/project/TEST_REPORT.md).

The multilingual voice model is optional. After the AI service starts, download the local Whisper tiny model into the persistent model volume:

```powershell
docker compose exec ai-service python -c "from huggingface_hub import snapshot_download; snapshot_download(repo_id='Systran/faster-whisper-tiny', local_dir='/models/voice')"
```

The report form checks availability and keeps text reporting available when the model is absent. Voice recordings are limited to 60 seconds, processed by the local AI service, and presented for review before insertion into the report.

## Performance check

With the API running, collect warm local response samples using:

```powershell
npm run benchmark:api
```

The script warms each endpoint 10 times, then records 60 sequential response samples for `/health` and `/analytics/public-transparency`. Results are local diagnostics, not a concurrent-load or production benchmark. See [PERFORMANCE_REPORT.md](docs/project/PERFORMANCE_REPORT.md).

## Project structure

```text
frontend/       React, TypeScript, Vite, MapLibre and client components/pages
backend/
  api/          NestJS API, feature modules, TypeORM migrations and unit tests
  ai-service/   FastAPI, local Sentence Transformers and OpenCV pipeline
database/       Database ownership and migration notes; TypeORM source stays with the API
tests/          Playwright end-to-end browser journeys
docs/
  architecture/ System architecture, API, database and AI implementation
  guides/       Citizen, administrator, field worker and demo walkthroughs
  operations/   Deployment and privacy/security guidance
  project/      Plans, feature notes, test results and performance reports
  reference/    Third-party license information
scripts/        Windows setup, start, stop, health, admin and demo commands
```

Start at [docs/README.md](docs/README.md) for the full documentation index. Backend unit tests remain next to their service code; browser journeys live under `tests/e2e`.

## Important deployment boundary

This repository is a runnable academic/project demonstration, not a municipal service deployment. A real operator must configure organizational contact and retention policies, secure the host and backups, review applicable law and accessibility, and evaluate models and operational procedures before collecting public data. CivicSignal is not an emergency reporting service. Maps use the public OpenFreeMap Liberty style by default and require internet access; coordinate entry remains available if the map is unavailable.

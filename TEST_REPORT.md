# CivicSignal test and verification report

**Verification date:** 29 November 2026  
**Environment:** Windows 11, Node.js 24.14.0, npm 11.9.0, Python 3.13.12

## Passed

| Check | Result |
| --- | --- |
| `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1` | Passed. Created the ignored local `.env` with random development secrets and validated Compose configuration. |
| `npm run typecheck` | Passed for NestJS API and React web app. |
| `npm run lint` | Passed for API and web source. |
| `npm run test` | Passed: 6 Jest suites / 19 tests and 1 Vitest file / 1 test. Includes auth DTO validation, an HTTP-level Nest/Supertest check of signup validation and cookie authorization, role checks, assignment acceptance and evidence-stage gates, priority and duplicate scoring. |
| `npm run build` | Passed for API and web. Vite reports the lazy MapLibre chunk at approximately 1.1 MB minified (305 KB gzip). |
| `npm run test:e2e -- --workers=1` | Passed: 2 Chromium smoke tests covering public home, storage notice dismissal, privacy, FAQ, and registration form requirements. These use Vite and do not call the API. |
| `$env:RUN_MODEL_TESTS='1'; apps/ai-service/.venv/Scripts/python.exe -m pytest -q apps/ai-service/tests` | Passed: 5 tests, including actual CPU inference using the downloaded `all-MiniLM-L6-v2` model and an expected road-damage ranking. OpenCV image checks and authentication/error responses also passed. One upstream Starlette deprecation warning was emitted. |
| `apps/ai-service/.venv/Scripts/ruff.exe check apps/ai-service/app apps/ai-service/tests` | Passed with no lint findings. |

The model inference confirms the model can load and run locally. It does not establish category accuracy, calibration, bias, language coverage or operational fitness on a municipality's reports.

## Blocked integration checks

- Docker Compose syntax/configuration validation passed, but `docker info` cannot connect to `npipe:////./pipe/dockerDesktopLinuxEngine`; the Docker Desktop Linux engine is not running/available in this environment.
- The installed Windows PostgreSQL 19 service asks for credentials that were not supplied and its installation does not include the PostGIS extension control files. No existing database was modified.
- Consequently, the PostGIS migration, real API/database integration, geospatial queries, seeded demo flow and complete authenticated citizen/admin/worker browser journey could not be executed here. The setup, admin provisioning and demo scripts are present; they still need an environment with Docker Compose/PostGIS to exercise.

## Dependency audit

`npm audit` reports **11 moderate advisories** and no high or critical advisories. The production dependency tree alone reports 3 moderate advisories in the `glob` / `minimatch` chain pulled by TypeORM 0.3.31. npm's suggested forced fix upgrades TypeORM to 1.x, which is a breaking major-version change for the installed Nest TypeORM adapter, so it was not applied without an implementation and migration review. Development audit findings include the Jest/ts-jest toolchain dependency graph. Re-run `npm audit` before public deployment.

## Known implementation boundaries

- No YOLO detector or domain-trained infrastructure classifier is shipped. Image analysis reports image integrity, blur quality and perceptual similarity only.
- NetworkX road-network routing is not implemented because no municipal road graph or worker location coordinates are part of the local data. Worker recommendations use department/category fit, workload, capacity and availability.
- Map tiles/styles use the public OpenFreeMap service; they require internet and are not included in local app assets. Coordinate entry remains available.
- The large MapLibre chunk is lazy-loaded but still triggers a Vite size advisory. It can be reduced with a custom MapLibre build strategy if initial map load becomes a measured performance issue.
- Vitest emits deprecation warnings from the installed Vite React plugin for legacy `esbuild` options; these do not fail the tests.

## Retest commands

See [README.md](README.md) for local setup. With Docker Desktop running, start the stack, provision an administrator, seed demo data if desired, then check `http://localhost:3000/api/v1/health`, `http://localhost:3000/api/v1/health/ai`, `http://localhost:3000/api/docs`, and `http://localhost:8025` before exercising the full role workflows.

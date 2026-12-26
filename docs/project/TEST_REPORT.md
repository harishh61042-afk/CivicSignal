# CivicSignal 2.0 test and verification report

**Verification date:** 29 November 2026  
**Environment:** Windows 11, Node.js 24.14.0, npm 11.9.0, Python 3.13.12, Docker Compose with PostGIS 16

## Passed checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed for NestJS API and React web app. |
| `npm run lint` | Passed for API and web source. |
| `npm run test` | Passed: 10 Jest suites / 37 tests and 1 Vitest file / 1 test. Covers result unwrapping for PostgreSQL `UPDATE ... RETURNING`, refresh-session revocation, SLA locking/deduplication/deadline updates, analytics thresholds/filters, complaint message permissions, and authenticated complaint event access. |
| `npm run build` | Passed for API and web. Vite reports a MapLibre chunk of 1,099.55 kB (304.66 kB gzip) and Recharts circular re-export warnings; see [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md). |
| `npm run test:e2e -- --workers=1` | Passed: 5 Chromium journeys on the Vite server for public home/privacy/FAQ, registration form requirements, live transparency data/suppression, a 390 px mobile transparency viewport with no horizontal overflow, and PWA manifest icon sizes. |
| `backend/ai-service/.venv/Scripts/python.exe -m pytest -q tests` with `RUN_MODEL_TESTS=1` | Passed: 9 tests, including local sentence-embedding model inference. One upstream Starlette/AnyIO deprecation warning. |
| AI service model-free test run | Passed: 8 tests; 1 model inference test skipped unless `RUN_MODEL_TESTS=1`. |
| `npm run benchmark:api` | Completed 60 warm samples per endpoint; latest figures and limits in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md). |
| Compose database migrations | Both additive migrations applied to the existing database without a reset. Counts remained 1 user, 1 complaint and 1 complaint image. The existing queued AI retry completed after the query-result fix. |
| Live service smoke checks | PostgreSQL, API, AI service and Mailpit reported healthy. API health and public transparency returned HTTP 200. An unauthenticated admin SLA request returned HTTP 401. The Vite dev server on 5173 and production preview on 5174 both returned HTTP 200. |
| Production browser smoke | The same 5 Chromium journeys passed against the current `vite preview` build with `E2E_BASE_URL=http://localhost:5174`; the preview served the 192 px PNG PWA icon with HTTP 200. |

## Service startup note

The Vite server already uses `127.0.0.1:5173`. Compose now supports `WEB_HOST_PORT`; the ignored local `.env` uses 5174 with matching `WEB_ORIGIN` entries. The current development server is live at `http://localhost:5173`, and the current production build is live through `vite preview` at `http://localhost:5174`. A fresh `.env` still defaults to 5173; set an unused port and include its localhost origins in `WEB_ORIGIN` when running both at once.

The attempt to rebuild the Docker web image after adding PWA icon assets timed out while `npm ci` contacted `registry.npmjs.org`. The app's local production build succeeded and is what the 5174 preview serves. The Docker web service is stopped in this session; the API, database, AI and Mailpit Compose services remain healthy. Retry `docker compose up --build -d` when npm registry access is available.

The local voice model is present in the persistent Docker model volume. A one-second silent WAV request exercised decoding/inference plumbing and returned a review-required empty transcript; this validates request handling only, not speech-recognition accuracy. Human audio transcription quality was not evaluated.

## Security and dependency checks

`npm audit --omit=dev` reports **3 moderate advisories** in `glob` and `minimatch`, pulled through TypeORM 0.3.31. npm's forced remediation would upgrade TypeORM to 1.1.3, a breaking major change for this installed adapter. That change was not applied. No high or critical advisories were reported by this production-only audit. Reassess the dependency tree before a public deployment.

The root `.env` is matched by `.gitignore` and is not tracked in the current checkout. This upgrade work did not push or publish the project.

## Coverage limits

- The Compose database has one real complaint, below the public aggregate threshold of five. The dashboard correctly returns an insufficient-data state; there is not enough data to demonstrate non-empty public metrics, hotspot clusters or supported predictive forecasts.
- The browser suite does not sign in or exercise the complete citizen/admin/worker workflows, microphone capture, offline network interruption/retry, SSE reconnection, or message attachment upload. Unit coverage includes targeted permissions and result-shape regressions, but these are not substitutes for full integration journeys.
- No disposable 100/1,000/10,000-report datasets, concurrent-user load, Lighthouse run, screen-reader audit or multi-device test was run. No timing result is claimed for those scenarios.
- Docker Compose integration confirms migration/startup and live public endpoints against the persistent database. Tests did not run against a reset or seeded disposable database.
- Python emits one upstream deprecation warning; Vite/Vitest emit React plugin option deprecation warnings. The production build also reports the large lazy map chunk and Recharts chunk-cycle warning.
- Docker's web image rebuild encountered an npm registry idle timeout; the latest local production build and preview were used for production browser verification.

## Reproduction commands

With Docker Desktop available, use the Windows commands in `README.md`. Then run:

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e -- --workers=1
$env:E2E_BASE_URL = 'http://localhost:5174'
npm run test:e2e -- --workers=1
backend/ai-service/.venv/Scripts/python.exe -m pytest -q tests
$env:RUN_MODEL_TESTS = '1'
backend/ai-service/.venv/Scripts/python.exe -m pytest -q tests
npm run benchmark:api
```

Run the Python commands from `backend/ai-service`.

# CivicSignal 2.0 upgrade plan and status

## Scope

Keep the existing React, NestJS, FastAPI, PostgreSQL/PostGIS, MapLibre and Docker Compose architecture. Preserve the persistent local records, cookie authentication, roles, privacy controls and cream/charcoal/warm-yellow palette. Schema changes are additive. The optional AI models run locally; the public map style still needs internet access.

## Implementation status

- [x] Keep the existing citizen, administrator and field-worker workflows and persisted records.
- [x] Add PostGIS `ST_ClusterDBSCAN` administrator hotspots with date/category/radius/count filters.
- [x] Add configurable sample response targets, persisted deadlines, restart-safe escalation checks, deduplicated alerts, extensions with reasons, and an administrator SLA view. Targets are demonstration settings, not municipal commitments.
- [x] Add proximity-based worker route sequencing with Haversine distances and explicit navigation limitations.
- [x] Store SHA-256 hashes on processed resolution images, flag matching image hashes, and allow an administrator to accept or reject evidence with a before/after comparison slider.
- [x] Add English, Telugu and Hindi UI resources, saved language preference, and optional local Whisper transcription with a 60-second recording limit and mandatory transcript review.
- [x] Add a PWA shell, static asset caching that excludes API responses, account-scoped IndexedDB report drafts, online retry states and server-enforced idempotency keys.
- [x] Add authenticated, per-complaint SSE updates. The server polls the authorized snapshot every five seconds; the client also refreshes the REST view on reconnect.
- [x] Add complaint conversations for report owners, administrators and assigned workers, with bounded text/image attachments, read markers and in-app notifications.
- [x] Add a public transparency dashboard with actual database aggregates, minimum group size five, one-kilometre map cells, date filters and print layout.
- [x] Add predictive maintenance summaries using 48-month seasonal-naive complaint counts, chronological six-month holdout evaluation against a last-month baseline, and a suppressed insufficient-data state.
- [x] Add shared scroll-to-top controls for public and signed-in layouts, reduced-motion handling and mobile viewport coverage.
- [x] Fix TypeORM `UPDATE ... RETURNING` result handling that had broken registration/profile/session updates and AI queue recovery.
- [x] Apply migrations to the existing Compose database without resetting it; preserve the existing user, report and image records.
- [x] Add feature, security, dependency, license, test, performance, changelog and demonstration documentation.
- [x] Run type, lint, unit, browser, local AI, production build and warm API benchmark checks; document skipped and blocked coverage.

## Architecture and data changes

Migrations `SlaSchema1764500000000` and `CivicSignalFeatures1764510000000` add SLA policy/deadline/escalation data, complaint-message/read/attachment data, evidence hashes, preferred language, and complaint idempotency keys. PostGIS analysis and public aggregates query stored complaint data; no public copy of private records is created. Deadline processing and AI queue state remain in PostgreSQL.

The browser stores only report drafts and their selected image blobs in IndexedDB. Drafts are associated with an account ID and are removed on sign-out or an in-app account switch. The service worker caches the app shell and same-origin static assets; it bypasses API paths and other origins.

## Verification evidence

- Existing Compose data before and after migration: 1 user, 1 complaint, 1 complaint image. The complaint's queued AI retry completed after the query result fix.
- `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`: passed.
- `npm run test:e2e -- --workers=1`: 5 Chromium journeys passed, including public transparency, a 390 px mobile viewport and PWA manifest icons.
- AI service pytest: final result recorded in [TEST_REPORT.md](TEST_REPORT.md); actual model inference is opt-in and recorded separately.
- `npm run benchmark:api`: 60 warm samples each for local health and public transparency are recorded in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- Local API health and public transparency requests returned HTTP 200. The existing dev server at `http://localhost:5173` served the app and the live browser suite passed against it.

## Known limits and remaining verification

- The current dataset has one complaint. Public statistics are correctly suppressed, hotspot results and forecasts cannot demonstrate supported clusters or forecast values, and production-scale query performance has not been measured.
- The route planner orders stops by straight-line proximity. It does not compute road routes, traffic, travel time or road distance.
- SSE is streamed from five-second server-side polling, not a WebSocket push broker.
- Telugu and Hindi cover navigation and report-entry strings; the entire application, validation, notification and all service content are not translated.
- Predictive results use report counts as a proxy. There is no asset inventory, verified maintenance history or calibrated infrastructure-failure risk model.
- Browser tests do not exercise authenticated administrator/worker workflows, offline reconnect across an actual network interruption, real microphone input, accessibility automation, or large synthetic datasets. See [TEST_REPORT.md](TEST_REPORT.md).
- `npm audit --omit=dev` reports three moderate issues in `glob`/`minimatch` through TypeORM 0.3.31. npm's forced fix is a breaking TypeORM major upgrade and was not applied.
- The current Vite dev server is live on 5173 and a production preview from the successful local build is live on 5174. Docker web image refresh timed out at the npm registry, so the Compose web service is stopped; backend Compose services remain healthy. `WEB_HOST_PORT` is configurable. See [TEST_REPORT.md](TEST_REPORT.md).

## Further work before a public deployment

Evaluate the dependency audit and update TypeORM with migration/adapter compatibility work; run authenticated role journeys against disposable seeded data; add offline sync and real-time reconnect browser tests; exercise accessibility with keyboard/screen-reader tooling; benchmark 100/1,000/10,000-record disposable datasets and concurrent requests; complete UI translations; and validate backup/restore, retention, HTTPS, map-provider terms and municipal operating procedures.

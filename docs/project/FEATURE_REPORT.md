# CivicSignal 2.0 feature report

## Implemented behavior

### Operations and analytics

- Administrator hotspot analysis uses PostGIS `ST_ClusterDBSCAN`, with date, category, radius and minimum-report filters.
- SLA policy rows, per-report deadlines, escalation history and deadline extensions are stored in PostgreSQL. A periodic worker checks overdue work after restart and deduplicates escalation alerts. Default values are demonstration targets, not official municipal service levels.
- Worker task ordering uses greedy nearest-neighbor selection with Haversine distance. It returns a sequence and straight-line distance, not road navigation, traffic or travel time.
- Predictive maintenance uses monthly report counts by category. With adequate history it calculates a three-step seasonal-naive estimate and evaluates the latest six months against a last-month baseline. Area signals use one-kilometre complaint-count cells. The output explicitly describes these as report-count proxies, not asset failure or repair-history forecasts. The current one-report database yields an insufficient-data state.

### Evidence and communication

- Processed resolution images store SHA-256 metadata. Matching hashes can be shown as a reuse signal; administrators make the decision. The complaint detail view has a before/after comparison slider.
- Complaint-specific messages are limited to the report owner, administrators and assigned field workers. Text is capped at 4,000 characters; up to three validated, re-encoded images of 5 MB each can be attached. Read markers and in-app notifications are persisted.
- Authenticated server-sent complaint status events authorize each report snapshot. The API sends updated snapshots using a five-second poll; the browser retains REST refresh behavior on reconnect. This is not a push broker or WebSocket implementation.

### Resident access

- The public transparency page uses actual database aggregates, suppresses headline metrics and grouped outputs below five reports, maps only one-kilometre cells and supports date filters and printing. It identifies CivicSignal as an academic project.
- PWA support includes 192 px and 512 px cream/charcoal/yellow icons, caches the anonymous shell and requested same-origin static assets, and excludes `/api/`. Report drafts and selected image blobs are stored in IndexedDB by account ID. Draft retry uses a server-enforced idempotency key and exposes failure/retry status.
- English, Telugu and Hindi resources cover the navigation and report-entry flow. Other content and all validation/notification copy are not fully translated.
- Optional local Whisper tiny voice transcription supports English, Telugu and Hindi choices. Recording is capped at 60 seconds, audio is processed by the local AI service, and the resident must review and insert the transcript. The feature degrades to text entry when the local model or microphone is unavailable.
- Shared scroll-to-top controls are included in public and signed-in layouts and honor reduced-motion preferences.

## Reliability fix

TypeORM's PostgreSQL driver returns `UPDATE ... RETURNING` as a tuple containing rows and row count. CivicSignal code treated that tuple as a flat row array. A shared result-unwrapping helper now handles both query result shapes. This corrected account registration/profile/session updates, several administrative updates, notifications and AI queue updates. A revoked refresh-session test now checks the empty `RETURNING` case. Interrupted AI processing is returned to a retryable state on API startup.

## Limits

This upgrade adds the features above but does not constitute a full municipal deployment. The dataset is too small to publish public statistics, show hotspot clusters or generate a supported forecast. The route ordering is proximity-based. Real-time status is refreshed by a five-second poll. Telugu and Hindi coverage is partial. Speech quality and multilingual recognition accuracy have not been measured on representative residents' audio. Offline persistence and idempotency are implemented, but end-to-end sync over a deliberately interrupted connection remains untested. See [TEST_REPORT.md](TEST_REPORT.md) and [UPGRADE_PLAN.md](UPGRADE_PLAN.md).

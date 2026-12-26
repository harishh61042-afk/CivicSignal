# Changelog

## CivicSignal 2.0 upgrade (29 November 2026)

### Added

- PostGIS issue hotspot analysis with administrator filters.
- Persisted response targets, complaint deadlines, escalation history and justified extensions.
- Field-worker proximity route sequencing with an explicit straight-line distance limitation.
- Resolution evidence SHA-256 metadata, image reuse signals and human before/after review.
- Saved English/Telugu/Hindi language choice, translated report-entry/navigation strings and optional local voice transcription.
- PWA shell, static-only service-worker caching, account-scoped offline drafts and idempotent synchronization retries.
- Authorized complaint status event streams and complaint-scoped messages with image attachments/read markers.
- Public, thresholded transparency aggregates and data-supported predictive maintenance summaries.
- Shared accessible scroll-to-top control.
- Configurable Compose web host port so a production container can run alongside Vite development.
- API benchmark script and feature, security, performance, test, license and demonstration reports.

### Fixed

- Normalized TypeORM PostgreSQL `UPDATE ... RETURNING` results before reading rows. This fixed affected authentication/profile/session, administration, notifications and AI queue update paths.
- Re-queued interrupted AI work after API restart so stale processing rows can be retried.
- Preserved existing database records while applying additive feature migrations.

### Limits

Public statistics and forecasts stay suppressed when records do not meet the feature thresholds. The route plan is a proximity order, event updates are emitted from five-second polling, and translations cover only selected UI flows. See [FEATURE_REPORT.md](docs/project/FEATURE_REPORT.md) and [UPGRADE_PLAN.md](docs/project/UPGRADE_PLAN.md).

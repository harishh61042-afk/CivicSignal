# CivicSignal demonstration guide

# Demonstration Guide

The full citizen, administrator, and field-worker walkthrough is in the [demonstration guide](docs/guides/DEMONSTRATION_GUIDE.md).

## Start the local project

```powershell
.\scripts\setup.ps1
.\scripts\start.ps1
.\scripts\health.ps1
.\scripts\provision-admin.ps1
```

Open the web app at <http://localhost:5173>, Swagger at <http://localhost:3000/api/docs>, and Mailpit at <http://localhost:8025>. The setup/admin scripts prompt for local credentials. Do not use demonstration accounts on a deployed service.

## CivicSignal 2.0 walkthrough

1. Sign in as a citizen and submit a fresh report with a location and clear photo. Review AI suggestions; they are decision support, not automatic municipal decisions. Save a draft and test reconnect sync only with non-sensitive test content.
2. Open the complaint detail and inspect status updates, participant messages and image evidence. Reuse signals and hashes support review; a human accepts or rejects the evidence.
3. Sign in as administrator to review issue hotspots, SLA settings/escalation history, worker assignment, audit records and the proximity route sequence. Do not describe the sequence as a road route.
4. In the report form, switch language or use the optional local voice model. Review and edit any transcript before inserting it.
5. Visit `/transparency` without signing in. With fewer than five stored reports, the page hides publishable totals and explains the threshold. With suitable records, use date filters and print view.
6. Open administrator predictive maintenance. With fewer than 48 months and 12 reports in a category, forecasts remain unavailable and the page shows an insufficient-data state.
7. Resize the browser to a phone width and verify navigation and the map. The Playwright smoke suite includes a 390 px no-horizontal-overflow check for public transparency.

All values shown come from the local database. Seeded rows are marked `[DEMO]`; they are not municipal records. Response targets, report-count risk signals and forecasts are academic demonstrations, not official commitments or confirmed infrastructure failures.

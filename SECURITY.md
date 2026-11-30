# Security and privacy notes

This file describes controls implemented in the project. It is not a legal compliance certification or an operational security review.

## Existing identity and access controls

- Public signup creates citizen accounts only; staff accounts are created by an administrator workflow.
- Argon2id password hashes, short-lived access cookies, rotated refresh sessions, SHA-256 stored refresh-token hashes, one-time password-reset tokens, DTO validation, Helmet headers and API throttles are used by the API.
- Citizen report and image access is scoped to ownership. Field-worker access is scoped to active/completed assignment. Complaint messages and status-event snapshots separately enforce report participation. Administrator routes require the administrator role.
- Parameterized SQL is used for database values. The AI service requires an internal service token.

## New feature safeguards

- **Public analytics:** only aggregates are returned. Groups below five are suppressed; public map cells are one kilometre. No names, emails, descriptions, photos, internal worker data or conversations are part of this API response.
- **Offline drafts:** IndexedDB stores report draft text and selected image blobs in the current browser profile, keyed by account ID. It does not store session tokens. Sign-out and in-app account switching remove that account's drafts. Same-origin service-worker caches never intercept `/api/` responses.
- **Messages:** access is checked against report owner, administrator role or worker assignment. Bodies are capped at 4,000 characters; message uploads are limited to three JPEG/PNG/WebP files, 5 MB each, re-encoded with Sharp and written under generated storage keys. Notification content avoids direct contact details.
- **Voice:** audio upload is bounded and the browser recording stops at 60 seconds. The optional local Whisper model is in a Docker volume, not sent to a hosted transcription API. The transcript is editable and is not submitted until the user inserts it into the report.
- **Evidence:** SHA-256 detects identical processed image bytes. It does not establish who took a photo, when it was taken or whether its contents are truthful. A human makes the acceptance decision.
- **Event stream:** the authenticated endpoint authorizes each complaint snapshot before sending it and does not broadcast reports globally. The stream polls at five-second intervals.
- **Idempotency:** report sync keys are scoped to the authenticated reporter and stored with the complaint to prevent a retry from creating an additional report.

## Local deployment settings

`.env` contains local secrets and is ignored by Git. Generate unique values with `scripts/setup.ps1`; never copy `.env` into a public repository. The Compose services bind ports to loopback. Set `COOKIE_SECURE=true` behind HTTPS in a production deployment and configure origin allow-lists, proxy trust, TLS, backups, encrypted storage, mail delivery and secret rotation for that environment.

## Dependency finding

On 29 November 2026, `npm audit --omit=dev` reported three moderate advisories in `glob` and `minimatch` through TypeORM 0.3.31. The automated forced fix would make a breaking TypeORM 1.1.3 upgrade. It was not applied without compatibility and migration work. Review `npm audit --omit=dev` before publishing or deploying.

## Operational gaps

The repository does not provide backups, encryption-at-rest management, malware scanning, MFA, identity verification, centralized security monitoring, distributed persistent rate limiting, formal access reviews or an incident response process. The persistent volumes are not backups. Operators must establish retention and lawful-basis policies, protect report text/photos from over-collection, test restoration and define a non-emergency contact process before accepting real public data.

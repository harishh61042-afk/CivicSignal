# Privacy and security controls

This document describes implemented controls, not a legal compliance certification. A deploying municipality must publish its own lawful basis, contact route, retention schedule and policies before accepting real reports.

## Identity and sessions

- Public registration is fixed to the citizen role. Staff accounts are created by a local administrator workflow.
- Passwords are hashed with Argon2id. API credentials use HttpOnly, SameSite cookies; access tokens are short-lived and refresh tokens are rotated and stored only as SHA-256 hashes.
- Password reset links are random, one-time, stored as hashes and expire after 30 minutes. Password changes revoke active refresh sessions.
- Authentication responses avoid disclosing whether an email is registered. Failed login audit events store a generic reason and a keyed hash of client IP, not the submitted email or password.

## Authorization and transport

- NestJS guards enforce authentication and roles. Services scope citizen records to their owner and worker records to assignment; image streaming also checks caller access.
- Helmet headers, strict DTO allow-lists, parameterized SQL, upload validation, request throttling and internal AI service-token checks reduce common abuse paths.
- Compose development ports bind to localhost. The `COOKIE_SECURE` setting must be enabled behind HTTPS. Production network and reverse proxy settings are operator responsibilities.

## Location, reports and images

- Browser geolocation is only requested on a user action. Reports keep submitted coordinates for routing and analysis.
- Public report responses omit account identity and private report fields. The public map is designed to expose only limited issue context and coordinates for open reports.
- API validates image content and bounds size/dimensions, re-encodes photos to remove embedded metadata, uses generated storage keys and checks access before streaming private images.
- The AI service receives description text and image bytes for analysis but not account names, emails or phones. It is token-protected and internal to Compose.

## Audit, retention and deletion

Administrative corrections, priority/duplicate decisions, assignment, account actions and relevant authentication events are written to audit or domain-history tables. A citizen may request deletion. Approved deletion replaces identifying account fields, changes account status, revokes credentials and removes account-scoped notification/preference/feedback data. Complaint records and action history remain for accountability. This behavior and its suitability must be reviewed against applicable law before real use.

## Operational safeguards and gaps

- `.env` contains secrets and is ignored by Git. Generate unique secrets per local installation and use a secret manager for deployments.
- Backups, encryption at rest, vulnerability response, centralized security monitoring, malware scanning of image uploads, account verification/MFA, a persistent distributed rate-limit store, and formal access reviews are not implemented as deployment services in this project.
- The Compose database and upload volumes are persistent but are not backup systems. Protect, encrypt and test restoration of any real data.
- Do not include personal or sensitive details in report text, progress notes or image backgrounds. Do not use CivicSignal to request emergency assistance.

## CivicSignal 2.0 controls

- Public transparency uses actual aggregates, suppresses groups below five and publishes one-kilometre map cells. Its response excludes citizen identity, report descriptions, photos, conversations and internal worker data.
- The offline draft database stores report text and selected image blobs under an account ID. Session tokens are not stored in IndexedDB. Sign-out/account switching clears that account's draft records; app shell caching skips API paths.
- Complaint conversations are scoped to the report owner, administrators and assigned workers. Message images are validated and re-encoded before being stored. See [SECURITY.md](../../SECURITY.md) for limits and the current production dependency audit finding.
- Status events are authorized per complaint and use five-second server polling. The project does not use a globally broadcast event channel.
- SHA-256 evidence hashes indicate matching processed bytes; they do not prove photo origin, time or truth. Human review remains required.
- Optional voice transcription uses a local model volume and makes the transcript editable before it enters a report. Transcription quality and privacy procedures still require operational evaluation before real community use.

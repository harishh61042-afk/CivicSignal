# Database design

The initial TypeORM migration creates PostgreSQL tables and enables PostGIS and `pgcrypto`. UUIDs identify records. Event times use `timestamptz`. Complaint locations use `geography(Point,4326)` so distance/radius queries are measured in metres. The API uses parameterized SQL for PostGIS functions and maintains domain history explicitly.

## Entity relationship diagram

```mermaid
erDiagram
  DEPARTMENTS ||--o{ USERS : assigns
  DEPARTMENTS ||--o{ ISSUE_CATEGORIES : routes
  USERS ||--o{ COMPLAINTS : reports
  ISSUE_CATEGORIES ||--o{ COMPLAINTS : classifies
  COMPLAINTS ||--o{ COMPLAINT_IMAGES : stores
  USERS ||--o{ COMPLAINT_IMAGES : uploads
  COMPLAINTS ||--o| COMPLAINT_EMBEDDINGS : embeds
  COMPLAINTS ||--o{ AI_ANALYSIS_RESULTS : analyzes
  COMPLAINTS ||--o{ DUPLICATE_CANDIDATES : origin
  COMPLAINTS ||--o{ DUPLICATE_CANDIDATES : candidate
  COMPLAINTS ||--o{ COMPLAINT_RELATIONSHIPS : related
  USERS ||--o{ COMPLAINT_RELATIONSHIPS : reviews
  COMPLAINTS ||--o{ COMPLAINT_FOLLOWERS : followed
  USERS ||--o{ COMPLAINT_FOLLOWERS : follows
  COMPLAINTS ||--o{ PRIORITY_HISTORY : prioritizes
  COMPLAINTS ||--o{ ASSIGNMENTS : assigned
  USERS ||--o{ ASSIGNMENTS : works
  COMPLAINTS ||--o{ COMPLAINT_STATUS_HISTORY : records
  COMPLAINTS ||--o{ PROGRESS_UPDATES : updates
  COMPLAINTS ||--o{ RESOLUTION_EVIDENCE : proves
  COMPLAINT_IMAGES ||--o{ RESOLUTION_EVIDENCE : evidence
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--|| NOTIFICATION_PREFERENCES : configures
  COMPLAINTS ||--o{ FEEDBACK : rates
  USERS ||--o{ FEEDBACK : submits
  USERS ||--o{ REFRESH_SESSIONS : sessions
  USERS ||--o{ PASSWORD_RESET_TOKENS : resets
  USERS ||--o{ CONSENT_RECORDS : consents
  USERS ||--o{ DATA_DELETION_REQUESTS : requests
  USERS ||--o{ AUDIT_LOGS : acts
  USERS ||--o| WORKER_PROFILES : specializes
```

## Table groups

| Group | Tables | Purpose |
| --- | --- | --- |
| Identity | `users`, `worker_profiles`, `refresh_sessions`, `password_reset_tokens`, `consent_records` | Role/status, worker capability, hashed session and reset tokens, policy records |
| Routing | `departments`, `issue_categories` | Municipal team structure and category ownership |
| Reports | `complaints`, `complaint_images`, `complaint_embeddings`, `ai_analysis_results` | Report text/location, generated image storage references, embeddings and model outputs |
| Review | `duplicate_candidates`, `complaint_relationships`, `priority_history`, `complaint_status_history` | Suggested and confirmed relationships; reproducible decision history |
| Work | `assignments`, `progress_updates`, `resolution_evidence` | Task routing, field notes and verification evidence |
| Engagement | `complaint_followers`, `notifications`, `notification_preferences`, `feedback` | Follow state, user messages and resolution feedback |
| Governance | `data_deletion_requests`, `audit_logs` | Privacy request workflow and security/activity record |

## Important constraints and indexes

- Unique user email, complaint reference, image storage key, one embedding row per complaint, and one feedback row per citizen/report.
- Database checks constrain role, lifecycle status, AI state, priority range/band, image type/size, feedback rating and worker availability.
- Foreign keys preserve report and assignment history; images, followers, embeddings and analysis can be cascaded with their parent report.
- GiST index on complaint geography supports `ST_DWithin`; compound b-tree indexes support status/priority queues, citizen report lists, category/time views, worker assignments and unread notifications.
- `audit_logs.created_at` and complaint history indexes support recent activity and timelines.

## Location and privacy

PostGIS stores coordinates only after authenticated citizen submission. Browser geolocation is requested by an explicit user action. Public nearby/report views are shaped by API queries and omit reporter identity, private description/details and original photos; private images are served through an authorization-checked API route. Original filenames are not used as storage paths. Account deletion is reviewed and anonymizes identity while preserving complaint accountability history.

## Migration operations

The API runs migrations on startup after the Compose database health check. To explicitly run the migration through the API workspace in local development use `npm run migrate --workspace @civicsignal/api` with a local `DATABASE_URL`. The initial migration is the source of truth. There is no production migration rollback plan in this academic project; back up an operator's database before schema changes.

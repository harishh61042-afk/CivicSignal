# API documentation

The NestJS API uses the `/api/v1` prefix. Request schemas and response shapes are also published in Swagger at `http://localhost:3000/api/docs` when the stack is running. Unless noted public, routes require the `access_token` HttpOnly cookie. Refresh tokens are stored as token hashes in the database and rotated on refresh. DTO validation rejects unknown fields and coerces only declared numeric query/form values.

## Core endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | API and database readiness |
| `GET` | `/health/ai` | Public | Reachability of the internal AI service |
| `POST` | `/auth/register` | Public | Citizen-only registration |
| `POST` | `/auth/login` | Public | Start cookie session; generic invalid-credential message |
| `POST` | `/auth/refresh` | Refresh cookie | Rotate refresh session and access token |
| `POST` | `/auth/logout` | Public | Revoke refresh cookie and clear cookies |
| `GET` | `/auth/me`, `/auth/profile` | Signed in | Current identity and editable profile |
| `PATCH` | `/auth/profile` | Signed in | Update own name/phone |
| `POST` | `/auth/change-password`, `/auth/forgot-password`, `/auth/reset-password` | Signed in / public / public | Change password, request generic reset, consume expiring one-time token |
| `GET` | `/complaints/categories` | Public | Active report categories |
| `POST` | `/complaints/classify` | Citizen | Request category suggestions before submission |
| `POST` | `/complaints` | Citizen | Multipart report intake and images |
| `GET` | `/complaints` | Signed in | Role-appropriate list with filters and pagination |
| `GET` | `/complaints/summary` | Signed in | Role-scoped status totals |
| `GET` | `/complaints/nearby` | Citizen | Public issue points within a bounded radius |
| `GET` | `/complaints/:id` | Authorized caller | Complaint details/history, guarded by role and ownership/assignment |
| `GET` | `/complaints/:id/images/:imageId` | Authorized caller | Stream private complaint image after access check |
| `POST` | `/complaints/:id/status`, `/progress`, `/assign`, `/accept` | Admin / assigned worker | Status transitions, accepted task, field progress and administrator assignment |
| `GET` | `/complaints/:id/assignment-recommendations` | Administrator | Matching active workers and recommendation factors |
| `PATCH` | `/complaints/:id/priority`, `/category` | Administrator | Reasoned priority override or category correction |
| `POST` | `/complaints/:id/duplicates/:candidateId/review` | Administrator | Link/reject/reopen suggested duplicate relationship |
| `POST` | `/complaints/:id/follow`, `/feedback`, `/reopen`, `/retry-ai` | Citizen / administrator | Follow state, feedback, authorized reopening and AI retry |
| `GET` / `PATCH` | `/notifications`, `/notifications/:id/read`, `/notifications/read-all`, `/notifications/preferences` | Signed in | Own notifications and preferences |
| `GET` | `/analytics/overview`, `/analytics/export.csv` | Administrator | Filtered analytics and bounded formula-safe CSV |
| `GET` / `POST` / `PATCH` | `/admin/workers`, `/admin/departments`, `/admin/categories` | Administrator | Staff, team and category routing management |
| `GET` | `/admin/duplicates`, `/admin/audit-logs` | Administrator | Review queues and paginated audit records |
| `POST` / `GET` | `/privacy/deletion-requests` | Citizen | Create and view own deletion request |
| `GET` / `PATCH` | `/privacy/admin/deletion-requests` | Administrator | Review and approve/reject requests with a reason |

## Authentication and validation

- API session tokens are set as `HttpOnly`, `SameSite=Strict` cookies. `COOKIE_SECURE=true` should be used behind HTTPS. `WEB_ORIGIN` configures allowed credentialed CORS origins.
- Signup fixes the role to `citizen`; administrator provisioning is a local operator command and field workers are created in the admin UI.
- Passwords require at least 12 characters with lower-case, upper-case, digit and symbol, up to 128 characters.
- Uploaded report images are limited to validated JPEG, PNG and WebP content, 10 MB per image, and an API-configured count. The API re-encodes uploads and stores generated paths under `UPLOAD_DIR`.
- A global 150-request-per-minute throttle is applied per application instance. Production deployment needs a shared rate-limit store if multiple API replicas are used.
- Internal AI routes use `x-service-token` and are only exposed inside Compose; the browser must never call this service directly.

See the live OpenAPI document for required DTO fields, status values and generated schemas.

# CivicSignal implementation plan

## Workspace assessment

- Workspace was empty at project start; there are no existing source files or repository-specific instructions to preserve.
- Available local tools: Node.js 24.14.0, npm 11.9.0, Python 3.13.12, Docker 29.9.3, Git.
- The brief requires a React/TypeScript/Vite client, NestJS API, Python/FastAPI AI service, PostgreSQL/PostGIS, local Docker development, role-aware workflows, real AI/vision analysis, documentation, and tests.
- Compatibility check: current Vite documentation requires Node 20.19+ or 22.12+. Current Nest migration guidance lists Nest 12 runtime support from Node 20.19+ (with newer CLI generator requirements), so this project will pin Nest 11 to keep a straightforward CommonJS setup on the installed Node 24 runtime. Sentence Transformers currently recommends Python 3.10+ and PyTorch 2.2+; the local Python 3.13 runtime meets its Python floor.

## Architecture

- `frontend`: React + TypeScript + Vite SPA. Typed API client, accessible responsive pages, role-aware navigation, public, citizen, administrator and worker flows. Session credentials stay in secure HttpOnly cookies.
- `backend/api`: NestJS REST API with validation, Swagger, authentication and role/ownership authorization. TypeORM migrations target PostgreSQL/PostGIS. The API owns all database access and calls the internal AI service with timeouts.
- `backend/ai-service`: FastAPI service. Sentence Transformers embeddings power semantic category recommendations and complaint similarity; OpenCV/Pillow perform real image validation, EXIF removal, blur assessment and perceptual hashing. Results identify model/version and limitations.
- `backend/api/src/migrations`: PostGIS schema and initial category/department data; the API also provides a guarded local demo seeder.
- Docker Compose runs the four core services with persistent database, upload, and model-cache volumes, health checks, and environment configuration. No paid services are required.
- Complaint processing is resilient: submission persists first, AI failures produce a manual-review state, and users can still manage the complaint.

## Core data and workflow decisions

- UUID primary keys, UTC timestamps, constrained roles/statuses, foreign keys, and indexed `geography(Point, 4326)` coordinates.
- A complaint reference is unique and human-readable. Images are content-validated, re-encoded to remove metadata, and stored under generated names outside the web root.
- Complaint ownership and worker assignment are checked in API services/guards, including reads and mutations.
- Duplicate results are suggestions with evidence factors; only an administrator can link or reopen a relationship. Original complaint records remain intact.
- Priority is reproducible, rule-based decision support with visible score components and audited administrator overrides. It does not claim to assess emergencies.
- Status transitions are explicit, stored in history, and notifications are persisted transactionally where possible.
- MapLibre is used for local coordinates and map interaction. Tile URL is configurable, OSM attribution is displayed, and reporting remains usable without tiles.
- A local, freely usable general sentence-embedding model is used for semantic matching. No unsupported pothole object-detection capability will be claimed; image analysis is limited to implemented quality and similarity signals until a licensed, evaluated domain model is supplied.

## Delivery phases and progress

- [x] Phase 1: inspect workspace, review requirements, choose architecture and compatibility approach.
- [x] Create this implementation plan before source implementation.
- [x] Phase 2: initialize monorepo, pinned dependencies, environment templates, Docker and developer scripts.
- [x] Phase 3: create PostGIS schema, migrations, indexes, and explicitly labeled demo seed workflow.
- [x] Phase 4: implement secure authentication, provisioning, role-based authorization and profile/privacy operations.
- [x] Phase 5: implement complaint intake, protected image handling, lifecycle, history, notifications and ownership rules.
- [x] Phase 6: implement FastAPI embedding classification, OpenCV analysis, semantic duplicate service and model metadata.
- [x] Phase 7: implement transparent priority scoring, duplicate review/linking and worker recommendation/assignment.
- [x] Phase 8: implement citizen, administrator and field-worker web journeys against the API contracts.
- [x] Phase 9: add MapLibre location selection, issue discovery and dashboard map.
- [x] Phase 10: implement database-backed analytics, filtering and safe CSV export.
- [x] Phase 11: harden privacy, validation, rate limits, accessibility, keyboard and responsive behavior.
- [ ] Phase 12: add and verify Windows Docker and manual setup, health and admin provisioning commands. Scripts and Compose configuration are present and config validation passes; full service health and provisioning checks await a working Docker/PostGIS environment.
- [x] Phase 13: add unit, auth HTTP integration and public browser E2E coverage. PostGIS-backed API/analytics integration is not runnable in this environment.
- [ ] Phase 14: install dependencies, apply migrations, run real model inference, builds and relevant tests. Real model inference, builds and available tests pass; the migration and PostGIS checks remain unexecuted.
- [x] Phase 15: write architecture, database, API, AI, user, admin, deployment, demonstration, privacy and future-enhancement documentation.
- [x] Phase 16: record exact verification status, known limits and local run instructions in [TEST_REPORT.md](TEST_REPORT.md).

## Verification strategy

- Pin npm dependencies with lockfiles and Python dependencies with explicit constraints/lock information.
- Build all services and check backend/frontend types.
- Test priority and state transition rules, image hashing/quality behavior, auth/authorization, and AI classification/similarity.
- Use PostgreSQL/PostGIS integration checks for schema, spatial queries, API persistence and analytics when Docker is available.
- Use Playwright for the principal citizen/admin/worker journey when services can be started in this environment.
- Run at least one genuine local Sentence Transformer inference; report model download or runtime limitations instead of labeling a skipped run as passed.
- Record commands, passed/failed/skipped checks, model verification and outstanding limitations in [TEST_REPORT.md](TEST_REPORT.md).

## Acceptance tracking

The available source checks, real local model inference, auth HTTP integration and public browser smoke tests pass. Full acceptance remains pending a Docker/PostGIS run that applies the migration and exercises the authenticated citizen, administrator and worker lifecycle against a disposable database. See [TEST_REPORT.md](TEST_REPORT.md) for the environment constraint and dependency audit results.

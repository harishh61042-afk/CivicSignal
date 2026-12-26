# Architecture and system flows

## System architecture

```mermaid
flowchart LR
  C[Citizen browser] --> W[React + TypeScript + Vite]
  A[Administrator browser] --> W
  F[Field worker browser] --> W
  W -->|REST + HttpOnly cookie| N[NestJS API]
  N -->|parameterized SQL + PostGIS| P[(PostgreSQL / PostGIS)]
  N -->|private token + bounded requests| AI[FastAPI AI service]
  AI --> ST[Sentence Transformers]
  AI --> CV[OpenCV + Pillow]
  N -->|SMTP in development| M[Mailpit]
  W -->|style and map tiles| O[OpenFreeMap style / OpenStreetMap attribution]
```

Only the API reads or writes application database records. The AI service receives report text and, for image analysis, image bytes; it does not receive user account details. The API decides what to persist and whether a complaint is visible to a caller.

## Data flow

```mermaid
sequenceDiagram
  actor Citizen
  participant Browser as React client
  participant API as NestJS API
  participant DB as PostgreSQL/PostGIS
  participant AI as FastAPI AI
  Citizen->>Browser: Complete report, location and photo
  Browser->>API: Multipart report request + session cookie
  API->>API: Validate role, fields and image content
  API->>DB: Save complaint, image and initial history
  API->>AI: Request classification and image signals
  alt AI responds
    AI-->>API: Category ranking, embedding and quality/hash
    API->>DB: Persist analysis and update report
    API->>AI: Compare candidate report text/images
    AI-->>API: Similarity scores
    API->>DB: Save duplicate suggestions and priority factors
  else AI timeout or unavailable
    API->>DB: Mark manual review and retain report
  end
  API-->>Browser: Reference, status, category and candidates
  Browser-->>Citizen: Show confirmation and next steps
```

## Use cases

```mermaid
flowchart TB
  Citizen((Citizen))
  Admin((Administrator))
  Worker((Field worker))
  Report[Submit and follow issue]
  Discover[Browse nearby public issues]
  Account[Manage profile, password and privacy request]
  Review[Review reports, categories and duplicate suggestions]
  Assign[Create departments and workers; assign and reassign tasks]
  Analytics[Review analytics, export CSV and inspect audit log]
  Delete[Review personal data deletion requests]
  Progress[Accept work, post progress or blockage, submit completion evidence]
  Citizen --- Report
  Citizen --- Discover
  Citizen --- Account
  Citizen --- Feedback[Rate resolution / report unresolved]
  Admin --- Review
  Admin --- Assign
  Admin --- Analytics
  Admin --- Delete
  Admin --- Reopen[Reopen resolved or linked issue]
  Worker --- Progress
```

## Complaint lifecycle

```mermaid
stateDiagram-v2
  [*] --> submitted
  submitted --> under_review
  under_review --> verified
  under_review --> rejected
  verified --> assigned
  assigned --> in_progress
  in_progress --> blocked
  blocked --> in_progress
  in_progress --> pending_verification
  pending_verification --> resolved
  pending_verification --> in_progress: more work required
  resolved --> reopened
  reopened --> under_review
  submitted --> duplicate_linked: administrator confirms link
  under_review --> duplicate_linked: administrator confirms link
  duplicate_linked --> under_review: administrator restores report
  rejected --> under_review: administrator reopens report
  verified --> duplicate_linked: administrator confirms link
```

Transitions are checked by the API domain rules and recorded with actor, prior/new status, note and timestamp. An administrator confirms duplicate links and can reverse a link. Resolution evidence is attached to the complaint; municipal verification is an administrator decision.

## AI pipeline

```mermaid
flowchart LR
  T[Title + description] --> E[SentenceTransformer normalized embeddings]
  E --> P[Cosine similarity to category example prototypes]
  P --> R[Rank categories + alternatives]
  R --> C{Low top score or narrow margin?}
  C -->|yes| MR[manual_review]
  C -->|no| OK[completed, still requires human confirmation]
  I[Image bytes] --> V[Pillow decode verification + OpenCV decode]
  V --> D[Dimensions and byte limits]
  D --> Q[Laplacian variance blur signal]
  D --> H[64-bit DCT perceptual hash]
  Q --> S[Store review signals]
  H --> S
```

## Duplicate suggestion logic

```mermaid
flowchart TD
  New[New report] --> Nearby[Find active reports within PostGIS radius and 90 days]
  Nearby --> Sem[AI semantic similarity]
  Nearby --> Img[Optional perceptual hash similarity]
  Sem --> Score[Weighted score: proximity, semantic match, category, recency, optional image]
  Img --> Score
  Score --> Gate{Score >= 45, semantic >= .35, in radius and within 90 days?}
  Gate -->|no| Hide[Do not suggest]
  Gate -->|yes| Queue[Save candidate with factor evidence]
  Queue --> Human{Administrator review}
  Human -->|link| Linked[Link to canonical report; recalculate verified-report priority]
  Human -->|reject| Separate[Keep reports separate]
  Linked --> Undo[Administrator may reopen the relationship]
```

The score is an ordering aid, not a declaration that two reports are the same. Worker recommendations are also advisory and explain department/category match, active workload, capacity and availability. Worker location coordinates are not collected, so the current recommendation does not claim to rank travel distance.

## Worker recommendation and assignment

```mermaid
flowchart LR
  Complaint[Verified complaint] --> Workers[Active workers in matching department]
  Workers --> Eligibility[Check availability, active task cap and specialization]
  Eligibility --> Rank[Rank by category specialization and current workload]
  Rank --> Admin[Administrator reviews recommendations]
  Admin --> Assign[Assign or reassign]
  Assign --> History[Status history + assignment + audit event]
  Assign --> Notify[Notify worker and relevant followers]
  Worker[Worker] --> Accept[Accept / update / block / submit evidence]
  Accept --> Timeline[Complaint timeline]
```

## Report submission sequence

```mermaid
sequenceDiagram
  actor Citizen
  participant UI as Report page
  participant API as Complaints controller
  participant Service as Complaints service
  participant DB as PostGIS database
  participant AI as AI service
  Citizen->>UI: Fill title, description, category, point and photo
  UI->>API: POST /api/v1/complaints (multipart)
  API->>API: Authenticate citizen, validate DTO and photo
  API->>Service: Create validated report
  Service->>DB: Transaction: complaint, image, status and priority history
  Service->>AI: Classify, embed and analyze image (timeouts)
  AI-->>Service: Results or failure
  Service->>DB: Store analysis and nearby suggestions, or manual_review
  API-->>UI: Complaint reference and review state
  UI-->>Citizen: Confirmation with next steps
```

## Local deployment

```mermaid
flowchart TB
  subgraph Host[Developer machine]
    Browser[Browser :5173]
    Web[nginx + static React build :5173]
    API[NestJS :3000]
    DB[(PostGIS :5432, persistent volume)]
    AI[FastAPI :8000, model cache volume]
    Mail[Mailpit :8025 UI / 1025 SMTP]
    Uploads[(Uploads volume)]
  end
  Browser --> Web
  Browser --> API
  API --> DB
  API --> AI
  API --> Mail
  API --> Uploads
  AI --> Model[(Model cache)]
```

Compose maps web, API, database and Mailpit to localhost; the AI service is internal to the Compose network. See [DEPLOYMENT_GUIDE.md](../operations/DEPLOYMENT_GUIDE.md) for commands and configuration.

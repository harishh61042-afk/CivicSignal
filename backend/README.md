# Backend

The backend has two services because it uses both Node.js and Python:

- [`api/`](api/) is the NestJS API. Its feature modules keep controllers, DTOs, services, and API unit tests together.
- [`ai-service/`](ai-service/) is the FastAPI service for text and image analysis.

Use the API's `package.json` through the root npm workspaces. The root `requirements.txt` here is a convenience include for the AI service's Python dependencies; the service's pinned dependency files remain in `ai-service/`.

Database migrations live with the API in `api/src/migrations` because TypeORM compiles and runs them as part of the API.

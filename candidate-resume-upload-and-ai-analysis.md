# Candidate PDF Resume Upload and Background AI Analysis

The implementation is inherited from the current `dev` branch. Applicants upload a PDF through `POST /api/ats/resumes`. The API streams it to shared storage, validates the file, and saves its metadata. Submitting an application queues an AI analysis and responds before evaluation finishes. The FastAPI result is saved in PostgreSQL with the extracted text, score, recommendation, and skill matches. The API persists `AI_ANALYSIS_READY` notifications and emits the analysis and notification events after commit.

See the [ATS API reference](docs/backend/ats-service-api.md) for the upload and application contracts.

The ATS integration suite verified upload validation, storage access, the worker HTTP contract, skill match persistence, reanalysis failure, and Socket.IO delivery on this branch. The AI worker response came from a test fixture.

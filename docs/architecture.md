# Thesis and Project Management System (TPMS) Architecture Notes

## Separation of Concerns

Thesis and Project Management System (TPMS) uses a decoupled client-server architecture:

- **`backend/` (Django + Django REST Framework + PostgreSQL):** Owns domain models, business rules, authentication/authorization, database migrations, and JSON REST APIs under `/api/`.
- **`frontend/` (React + TypeScript + Vite + Tailwind CSS):** Owns UI rendering, client-side routing/state, and typed API requests to the backend via `VITE_API_BASE_URL`.

## Backend App Layout

- `backend/config/`: Project-level settings, root URL routing, WSGI/ASGI entrypoints.
- `backend/apps/`: Modular Django apps organized by domain. Currently contains `apps.core` for shared infrastructure endpoints (`/api/health/`). Future milestones will add domain apps such as `users`, `teams`, `supervision`, `submissions`, `evaluations`, and `defenses`.

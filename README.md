# Thesis and Project Management System (TPMS)

Thesis and Project Management System (TPMS) is a university thesis and capstone project management platform built with **React + TypeScript + Vite + Tailwind CSS** on the frontend and **Django + Django REST Framework + PostgreSQL** on the backend.

> **Current Milestone:** Initial development foundation (decoupled frontend/backend setup, PostgreSQL configuration via environment variables, CORS, and `/api/health/` readiness check).

---

## Project Structure

```text
tpms/
├── backend/          # Django + DRF REST API and PostgreSQL ORM
│   ├── config/       # Project settings, root URLs, WSGI/ASGI
│   ├── apps/         # Modular Django apps (starts with apps/core)
│   ├── manage.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/         # React + TypeScript + Vite + Tailwind CSS client
│   ├── public/
│   ├── src/
│   │   ├── api/      # Typed API client helpers
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── package.json
│   ├── vite.config.ts
│   └── .env.example
├── docs/             # Architecture and design notes
├── .gitignore
└── README.md
```

---

## Prerequisites

Make sure the following tools are installed locally:

- **Python** 3.11+ (tested with Python 3.13)
- **Node.js** 20+ and **npm** (tested with Node 22 / npm 10)
- **PostgreSQL** 14+ (local service running on port `5432`)
- **Git**

---

## 1. Local PostgreSQL Setup

Create a dedicated PostgreSQL database for Thesis and Project Management System (TPMS) (and optionally a dedicated database user). Note: the default database name remains `capstone_connect` for compatibility with existing collaborator setups.

Using `psql` (replace `postgres` if you use another superuser):

```sql
CREATE DATABASE capstone_connect;
```

Or via pgAdmin: connect to your local PostgreSQL server, right-click **Databases** -> **Create** -> **Database...**, and name it `capstone_connect`.

---

## 2. Backend Setup (Django + DRF)

Open a terminal in `backend/`:

```powershell
cd backend
```

### Create and activate a virtual environment

**Windows (PowerShell):**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### Install dependencies

```bash
pip install -r requirements.txt
```

### Configure environment variables

Copy `backend/.env.example` to `backend/.env` and fill in your values:

**Windows (PowerShell):**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
cp .env.example .env
```

Generate a `DJANGO_SECRET_KEY` and paste it into `backend/.env`:

```bash
python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
```

Set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_PORT` in `backend/.env` to match your local PostgreSQL setup.

### Configure email & password reset links

- **Local development:** Leave `EMAIL_HOST` empty in `backend/.env`. Django automatically uses `django.core.mail.backends.console.EmailBackend`, printing password reset emails cleanly in the backend server terminal.
- **Production SMTP:** Configure these environment variables in `backend/.env` (or your hosting environment):
  - `FRONTEND_URL` — Public frontend origin used to build reset links (for example, `https://tpms.university.edu`).
  - `PASSWORD_RESET_TIMEOUT` — Reset link expiration window in seconds (defaults to `3600`, or 1 hour).
  - `EMAIL_HOST` — SMTP server hostname (setting this enables `django.core.mail.backends.smtp.EmailBackend` automatically unless `EMAIL_BACKEND` overrides it).
  - `EMAIL_PORT` — SMTP port (typically `587` with `EMAIL_USE_TLS=True`, or `465` with `EMAIL_USE_SSL=True`).
  - `EMAIL_HOST_USER` & `EMAIL_HOST_PASSWORD` — SMTP authentication credentials (never hardcode or commit credentials).
  - `DEFAULT_FROM_EMAIL` — Sender address (for example, `TPMS Support <no-reply@university.edu>`).

### Apply initial migrations and start the API server

```bash
python manage.py migrate
python manage.py runserver
```

The backend will listen at `http://127.0.0.1:8000`.

---

## 3. Frontend Setup (React + Vite + Tailwind CSS)

Open a second terminal in `frontend/`:

```bash
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env`:

**Windows (PowerShell):**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
cp .env.example .env
```

Start the Vite development server:

```bash
npm run dev
```

The frontend will listen at `http://localhost:5173`.

---

## 4. Verification

1. **Backend health-check endpoint:** Visit `http://127.0.0.1:8000/api/health/` in your browser or run:
   ```bash
   curl http://127.0.0.1:8000/api/health/
   ```
   Expected response (`200 OK`) when PostgreSQL is connected:
   ```json
   {
     "service": "tpms-api",
     "timestamp": "...",
     "status": "ok",
     "database": "connected"
   }
   ```
2. **Frontend-to-backend communication:** Open `http://localhost:5173` in your browser. The **Backend API Connection Status** card should report **Connected to Django API & PostgreSQL** (or clearly indicate if PostgreSQL is not yet configured).

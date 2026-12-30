# PillSync — Medication Adherence, Refill Prediction & Caregiver Monitoring Platform

PillSync is a full-stack medication adherence, prescription management, and caregiver monitoring platform migrated to a **React.js (JavaScript)** frontend and a **Python FastAPI** backend with **SQLAlchemy**, **Alembic**, **JWT/OAuth2 RBAC**, **Tesseract OCR + spaCy**, **OpenAI API**, and **PostgreSQL / SQLite** support.

---

## Technology Stack

### Frontend (`frontend/`)
- **React 18** + **JavaScript (`.jsx` / `.js`)** built with **Vite**
- **HTML5**, **CSS3**, **Tailwind CSS v4**
- **React Router (`react-router-dom`)** for role-based navigation
- **Context API** (`AuthContext`, `NotificationContext`) for global auth & notification state
- **Axios** (`src/services/api.js`) with automatic JWT Bearer injection & single-flight refresh-token rotation
- **Recharts** for adherence and platform analytics charts
- **jsPDF + jspdf-autotable** for caregiver PDF reports

### Backend (`backend/`)
- **Python 3.10+** & **FastAPI** modular REST API (`backend/app/routers/`)
- **Pydantic v2** schemas & settings validation (`pydantic-settings`)
- **SQLAlchemy 2.0 ORM** with **Alembic** schema migrations
- **PostgreSQL** (production) & **SQLite** (local development) configurable via `DATABASE_URL`
- **Authentication & RBAC**: JWT access & refresh tokens, OAuth2 password flow (`/api/auth/token`), `bcrypt` password hashing, and backend-enforced permissions for `patient`, `caregiver`, and `admin` roles
- **AI & OCR**:
  - **Tesseract OCR** (`pytesseract` + `Pillow` + `PyMuPDF`) for image & PDF prescription extraction
  - **spaCy** (`en_core_web_sm`) + regex NLP parser for structured medicine, strength, schedule, and duration extraction requiring explicit user confirmation before creating medications
  - **OpenAI API** (`openai`) for the patient Health Assistant
- **Notifications & Scheduling**:
  - **APScheduler** background reminder worker (`process_medication_reminders`) with `dedupe_key` deduplication for dose reminders, missed-dose detection, low-stock alerts, prescription expiry notices, and caregiver alerts
  - Configurable provider adapters for **Firebase Cloud Messaging (Push)**, **Twilio (SMS)**, and **SendGrid (Email)**

### Deployment
- **Docker** (`frontend/Dockerfile`, `backend/Dockerfile`) & **Docker Compose** (`docker-compose.yml`) with persistent PostgreSQL and upload volumes
- Compatible with AWS (ECS/Fargate + RDS PostgreSQL + S3) and Azure (Container Apps / App Service + Azure Database for PostgreSQL)

---

## Architecture & Project Structure

```text
pillsync/
├── frontend/                  # React.js + JavaScript SPA
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/        # UI primitives, app shell, role widgets, charts
│   │   ├── context/           # AuthContext, NotificationContext
│   │   ├── hooks/             # useMe, usePatientData, useCaregiverOverview, useProtectedUrl
│   │   ├── layouts/           # PublicLayout, AuthLayout, AuthenticatedLayout
│   │   ├── pages/
│   │   │   ├── public/        # Home, Features, How It Works, About, Privacy, Terms
│   │   │   ├── auth/          # Login chooser, Role login, Signup, Forgot/Reset Password
│   │   │   ├── patient/       # Dashboard, Medicines, Scan, Schedule, History, Analytics, Refills, Assistant, Settings
│   │   │   ├── caregiver/     # Dashboard, Patients, Patient Monitor, Alerts, Refills, Reports, Settings
│   │   │   └── admin/         # Dashboard, Users, Caregivers, Monitoring, Analytics, Notifications, Audit Logs, Settings
│   │   ├── routes/            # React Router route definitions
│   │   ├── services/          # Centralized Axios client & domain API modules
│   │   ├── utils/             # Timezone math, dose expansion, adherence, refill prediction, CSV
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── .env.example
│   └── package.json
├── backend/                   # Python FastAPI REST API
│   ├── alembic/               # Alembic migration scripts & configuration
│   ├── app/
│   │   ├── core/              # config.py, database.py, security.py
│   │   ├── middleware/        # Request logging middleware
│   │   ├── models/            # SQLAlchemy ORM models
│   │   ├── routers/           # Modular API routers mounted under /api
│   │   ├── schemas/           # Pydantic request/response models
│   │   ├── services/          # OCR, AI, analytics, refill prediction, reminders, notifications, demo seeding
│   │   ├── utils/             # IANA timezone & date utilities matching frontend logic
│   │   └── main.py
│   ├── tests/                 # Pytest unit & API integration tests
│   ├── alembic.ini
│   ├── Dockerfile
│   ├── .env.example
│   └── requirements.txt
├── docker-compose.yml
├── .gitignore
└── README.md
```

---

## Local Development Setup

### Prerequisites
- **Node.js 20+** and **npm**
- **Python 3.10+**
- Optional (for OCR & spaCy locally):
  - **Tesseract OCR** binary installed and on `PATH` (or configured via `TESSERACT_CMD`)
  - **spaCy model**: `python -m spacy download en_core_web_sm`

### 1. Backend Setup

```bash
cd backend
python -m venv .venv
# On Windows:
.venv\Scripts\activate
# On macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python -m spacy download en_core_web_sm
cp .env.example .env
```

Apply database migrations (defaults to SQLite `pillsync.db`):

```bash
python -m alembic upgrade head
```

Start the FastAPI server:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive OpenAPI / Swagger docs are available at:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`

Run backend tests:

```bash
python -m pytest -v
```

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The React frontend runs at `http://localhost:5173` and communicates with the backend at `VITE_API_BASE_URL` (`http://localhost:8000/api` by default).

Build for production:

```bash
npm run build
```

---

## Database Setup & Migrations

PillSync supports both **SQLite** (local development) and **PostgreSQL** (production) through `DATABASE_URL`:

- **SQLite (default local)**:
  ```env
  DATABASE_URL=sqlite:///./pillsync.db
  ```
- **PostgreSQL (Docker / production)**:
  ```env
  DATABASE_URL=postgresql+psycopg2://pillsync:pillsync_secret@localhost:5432/pillsync
  ```

Schema tables managed by SQLAlchemy & Alembic:
- `profiles` & `user_roles`
- `caregiver_assignments`
- `medications`, `medication_schedules`, `dose_logs`
- `prescriptions`
- `medicine_inventory`, `stock_adjustments`, `refill_predictions`
- `notifications`, `notification_preferences`, `notification_deliveries`
- `system_settings`, `audit_logs`

Create and run migrations after schema changes:
```bash
cd backend
python -m alembic revision --autogenerate -m "describe change"
python -m alembic upgrade head
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | SQLAlchemy connection string (SQLite or PostgreSQL) | `sqlite:///./pillsync.db` |
| `SECRET_KEY` | Signing secret for JWT access/refresh/reset tokens | dev fallback |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token TTL in minutes | `60` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token TTL in days | `7` |
| `REMEMBER_REFRESH_TOKEN_EXPIRE_DAYS` | "Remember me" refresh token TTL | `30` |
| `FRONTEND_URL` | Frontend origin included in CORS and password reset links | `http://localhost:5173` |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | `http://localhost:5173,http://localhost:3000` |
| `UPLOAD_DIR` | Directory for uploaded prescriptions & medication photos | `./uploads` |
| `AUTO_SEED_DEMO` | Seed demo users and sample records when database is empty | `true` |
| `ENABLE_SCHEDULER` | Enable APScheduler reminder processing background loop | `true` |
| `REMINDER_POLL_SECONDS` | Background reminder check interval in seconds | `60` |
| `OPENAI_API_KEY` | OpenAI API key for Health Assistant | empty |
| `OPENAI_MODEL` | OpenAI chat model name | `gpt-4o-mini` |
| `TESSERACT_CMD` | Explicit path to `tesseract` binary (if not on `PATH`) | empty |
| `SPACY_MODEL` | spaCy NLP pipeline package name | `en_core_web_sm` |
| `FIREBASE_CREDENTIALS_PATH` | Path to Firebase Admin JSON service account | empty |
| `FIREBASE_CREDENTIALS_JSON` | Inline JSON Firebase service account credentials | empty |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID for SMS alerts | empty |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | empty |
| `TWILIO_FROM_NUMBER` | Twilio sender phone number | empty |
| `SENDGRID_API_KEY` | SendGrid API key for email notifications | empty |
| `SENDGRID_FROM_EMAIL` | Verified SendGrid sender address | empty |
| `ELEVENLABS_API_KEY` | Backend-only key for optional text-to-speech | empty |
| `ELEVENLABS_VOICE_ID` | ElevenLabs voice for read-aloud | `JBFqnCBsd6RMkjVDRZzb` |
| `ELEVENLABS_MODEL` | Speech synthesis model | `eleven_v3` |

### Assistant and sign-in

In the assistant, open **Voice** and enable **Natural voice with ElevenLabs**. This choice lasts until leaving the page. Read-aloud sends reply text, which can include health information, to ElevenLabs. Disable automatic playback to choose individual replies. Browser speech is the fallback. Keep the key in the backend environment and restart FastAPI after changing it.

Chat history uses private Supabase Storage when configured and local upload storage in offline development. Each account can reopen up to 50 chats with the latest 50 replies per chat. Caregiver history is scoped to the current assignment set. A change in assignments starts a fresh history. Deleting a chat leaves the separate voice log and clinical records intact.

### Supabase Auth in production

Production requires `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and a private `SECRET_KEY` in the backend environment. Set `FRONTEND_URL` and `CORS_ORIGINS` to the deployed HTTPS origin. Set `VITE_API_BASE_URL` on the frontend to the deployed API URL ending in `/api`. Keep server credentials out of Vite settings. The API reports readiness in `GET /api/auth/config` under `supabase_auth`.

1. In Supabase Authentication, enable email sign-in and email confirmation. Configure custom SMTP for delivery to users outside the project team.
2. Set the Auth Site URL to `https://pillsync-ivory.vercel.app`. Allow that origin with the paths `/login/patient`, `/login/caregiver`, `/login/admin`, and `/reset-password`. Add the corresponding local URLs for development.
3. If using Google OAuth, register `https://pillsync-ivory.vercel.app/auth/google/callback` in Google Cloud and configure the Google client credentials on FastAPI. Google sign-in continues through the separate verified Google flow.
4. Test signup, confirmation, login, refresh, logout and password recovery using an inbox you control. Confirm the deployed API reports `demo: false` and `supabase_auth: true`.

Supabase issues and refreshes email sessions. FastAPI validates access with the project’s Auth server and checks roles in `public.user_roles`. New verified accounts may request only patient or caregiver. Existing password users submit their current password first, verify their email, then sign in again. Only the verified matching ID and email can retire a profile’s legacy password hash. No bulk migration runs at startup. SQLite development retains isolated demo accounts.

### Frontend (`frontend/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Base URL for FastAPI REST endpoints | `http://localhost:8000/api` |

---

## API Overview (`/api`)

| Group | Key Endpoints |
|---|---|
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/token` (OAuth2), `POST /api/auth/refresh`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/change-password`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/demo` |
| **Users & Patients** | `GET/PUT /api/users/me`, `GET/PUT /api/patients/profile`, `GET /api/patients/dashboard`, `GET/PUT /api/patients/caregivers/{id}` |
| **Caregivers** | `GET /api/caregivers/dashboard`, `GET /api/caregivers/patients`, `GET /api/caregivers/patients/{patient_id}`, `POST /api/caregivers/assignments`, `DELETE /api/caregivers/assignments/{id}` |
| **Medications & Schedules** | `GET/POST /api/medications`, `GET/PUT/DELETE /api/medications/{id}`, `POST /api/medications/{id}/image`, `GET/POST /api/schedules`, `PUT/DELETE /api/schedules/{id}` |
| **Doses & Adherence** | `POST /api/doses/{id}/taken`, `POST /api/doses/{id}/missed`, `POST /api/doses/{id}/snooze`, `GET /api/adherence/history`, `GET /api/adherence/analytics` |
| **Prescriptions (OCR)** | `GET /api/prescriptions`, `POST /api/prescriptions/upload`, `POST /api/prescriptions/recognize`, `PUT/DELETE /api/prescriptions/{id}` |
| **Refills** | `GET /api/refills/predictions`, `POST /api/refills/update-stock`, `GET /api/refills/history` |
| **Notifications & Reminders** | `GET /api/notifications`, `PUT /api/notifications/{id}/read`, `PUT /api/notifications/read-all`, `DELETE /api/notifications/{id}`, `GET/PUT /api/notifications/preferences`, `POST /api/reminders/process`, `GET /api/reminders/upcoming` |
| **AI Assistant** | `POST /api/analytics/assistant` |
| **Admin** | `GET /api/admin/dashboard`, `GET /api/admin/analytics`, `GET /api/admin/users`, `PUT /api/admin/users/{id}`, `GET /api/admin/assignments`, `GET /api/admin/audit-logs`, `GET/PUT /api/admin/settings`, `GET /api/admin/deliveries`, `GET /api/admin/channels` |

---

## Docker & Cloud Deployment

Build and start **PostgreSQL + FastAPI backend (with Tesseract OCR & spaCy) + React/Nginx frontend**:

```bash
docker compose up --build -d
```

Services:
- Frontend UI: `http://localhost:3000`
- Backend API & Docs: `http://localhost:8000/docs`
- PostgreSQL: `localhost:5432` (persisted via `postgres_data` Docker volume)

Stop services (preserving PostgreSQL volume):
```bash
docker compose down
```

### AWS / Azure Compatibility
- Both containers are stateless aside from the database and `UPLOAD_DIR`.
- For production cloud deployment on AWS ECS/Fargate or Azure Container Apps:
  - Point `DATABASE_URL` to Amazon RDS for PostgreSQL or Azure Database for PostgreSQL.
  - Set a strong `SECRET_KEY`, production `FRONTEND_URL` / `CORS_ORIGINS`, and provider credentials (`OPENAI_API_KEY`, `SENDGRID_API_KEY`, `TWILIO_*`, `FIREBASE_CREDENTIALS_*`) in your cloud secret manager / environment variables.

---

## Demo Account Setup

When `AUTO_SEED_DEMO=true` (enabled by default in local development), the backend seeds role-specific demo accounts on startup (or via `POST /api/auth/demo` using the **Demo Sign-In** buttons on `/login/:role`):

| Role | Email | Password |
|---|---|---|
| **Patient** | `patient@pillsync.demo` | `Patient@123` |
| **Caregiver** | `caregiver@pillsync.demo` | `Caregiver@123` |
| **Admin** | `admin@pillsync.demo` | `Admin@123` |

Additional sample patients (`maria.chen@pillsync.demo`, `robert.james@pillsync.demo`, `priya.patel@pillsync.demo`) and caregiver (`sam.lee@pillsync.demo`) are seeded with realistic schedules, dose history, prescriptions, refill predictions, and audit events.

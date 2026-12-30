import asyncio
from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models  # noqa: F401
from app.middleware.request_logging import RequestLoggingMiddleware
from app.routers import (
    adherence,
    admin,
    analytics,
    auth,
    caregivers,
    chats,
    invitations,
    medications,
    notifications,
    patients,
    prescriptions,
    refills,
    reminders,
    schedules,
    sync,
    users,
    voice,
)
from app.services.demo_service import ensure_demo_accounts
from app.services.reminder_service import process_medication_reminders
from app.services.storage_service import ensure_storage_bucket

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("pillsync")


def _run_reminder_tick():
    db = SessionLocal()
    try:
        process_medication_reminders(db)
    finally:
        db.close()


async def _reminder_loop(stop_event: asyncio.Event):
    while not stop_event.is_set():
        try:
            await asyncio.to_thread(_run_reminder_tick)
        except Exception as exc:
            logger.warning("Background reminder tick error: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=max(15, settings.REMINDER_POLL_SECONDS))
        except asyncio.TimeoutError:
            continue


def _startup_sync():
    if not settings.is_sqlite:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    else:
        Base.metadata.create_all(bind=engine)
    ensure_storage_bucket()
    if settings.AUTO_SEED_DEMO and settings.demo_enabled:
        db = SessionLocal()
        try:
            ensure_demo_accounts(db)
        except Exception as exc:
            logger.warning("Demo auto-seed skipped: %s", exc)
        finally:
            db.close()


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(_startup_sync)

    stop_event = asyncio.Event()
    scheduler_task = getattr(app_instance.state, "scheduler_task", None)
    # PostgreSQL reminders are owned by the database scheduler.
    if settings.is_sqlite and settings.ENABLE_SCHEDULER and (scheduler_task is None or scheduler_task.done()):
        scheduler_task = asyncio.create_task(_reminder_loop(stop_event))
        app_instance.state.scheduler_task = scheduler_task

    try:
        yield
    finally:
        stop_event.set()
        if scheduler_task:
            scheduler_task.cancel()
            try:
                await scheduler_task
            except asyncio.CancelledError:
                pass
            app_instance.state.scheduler_task = None


app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$" if settings.ENVIRONMENT == "development" else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RequestLoggingMiddleware)

api_prefix = settings.API_PREFIX
app.include_router(auth.router, prefix=api_prefix)
app.include_router(users.router, prefix=api_prefix)
app.include_router(patients.router, prefix=api_prefix)
app.include_router(caregivers.router, prefix=api_prefix)
app.include_router(invitations.router, prefix=api_prefix)
app.include_router(medications.router, prefix=api_prefix)
app.include_router(schedules.router, prefix=api_prefix)
app.include_router(adherence.doses_router, prefix=api_prefix)
app.include_router(adherence.adherence_router, prefix=api_prefix)
app.include_router(prescriptions.router, prefix=api_prefix)
app.include_router(refills.router, prefix=api_prefix)
app.include_router(notifications.router, prefix=api_prefix)
app.include_router(reminders.router, prefix=api_prefix)
app.include_router(analytics.router, prefix=api_prefix)
app.include_router(admin.router, prefix=api_prefix)
app.include_router(voice.router, prefix=api_prefix)
app.include_router(chats.router, prefix=api_prefix)
app.include_router(sync.router, prefix=api_prefix)


@app.get("/")
def root_info():
    return {
        "status": "ok",
        "service": "pillsync-backend",
        "environment": settings.ENVIRONMENT,
        "health": "/health",
        "docs": "/docs",
        "api_prefix": settings.API_PREFIX,
    }


@app.get("/health")
@app.get(f"{api_prefix}/health")
def health_check(response: Response):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError:
        response.status_code = 503
        return {"status": "unavailable", "database": "unreachable"}
    return {
        "status": "ok",
        "service": "pillsync-backend",
        "environment": settings.ENVIRONMENT,
        "database": "sqlite" if settings.is_sqlite else "postgresql",
        "supabase_storage": settings.supabase_configured,
        "ai_provider": "gemini" if settings.gemini_configured else ("openai" if settings.OPENAI_API_KEY else "deterministic"),
    }

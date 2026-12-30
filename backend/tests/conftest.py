import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Configure test environment before importing app modules
_tmp_dir = tempfile.mkdtemp(prefix="pillsync_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_tmp_dir, 'test.db')}"
os.environ["UPLOAD_DIR"] = os.path.join(_tmp_dir, "uploads")
os.environ["AUTO_SEED_DEMO"] = "false"
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""
# A local .env may point to production storage, OAuth and notification services.
os.environ["ENVIRONMENT"] = "test"
for key in (
    "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
    "FIREBASE_CREDENTIALS_PATH", "FIREBASE_CREDENTIALS_JSON", "TWILIO_AUTH_TOKEN",
    "WHATSAPP_ACCESS_TOKEN", "SENDGRID_API_KEY", "BHASHINI_API_KEY", "ELEVENLABS_API_KEY",
):
    os.environ[key] = ""

from app.core.database import Base, get_db  # noqa: E402
import app.models  # noqa: E402, F401
from app.main import app as fastapi_app  # noqa: E402
from app.services.demo_service import ensure_demo_accounts  # noqa: E402

engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False}, future=True)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


fastapi_app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(scope="module", autouse=True)
def setup_db():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        ensure_demo_accounts(db, timezone_str="UTC")
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    with TestClient(fastapi_app) as c:
        yield c


@pytest.fixture()
def db_session():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

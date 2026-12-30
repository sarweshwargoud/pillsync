import secrets
from functools import lru_cache
from typing import List
from urllib.parse import urlparse
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "PillSync API"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_PREFIX: str = "/api"
    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = (
        "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,"
        "http://127.0.0.1:5174,https://pillsync-ivory.vercel.app"
    )

    # Database: SQLite for local dev, PostgreSQL for production
    DATABASE_URL: str = "sqlite:///./pillsync.db"

    # Supabase (PostgreSQL / Storage / API)
    SUPABASE_URL: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "pillsync-uploads"

    # JWT / Auth
    SECRET_KEY: str = "pillsync-dev-secret-change-in-production-min-32-chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    REMEMBER_REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # File storage
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_MB: int = 10

    # Demo & scheduler
    AUTO_SEED_DEMO: bool = True
    ENABLE_SCHEDULER: bool = True
    REMINDER_POLL_SECONDS: int = 60

    # AI & OCR
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    TESSERACT_CMD: str = ""
    SPACY_MODEL: str = "en_core_web_sm"

    # Notification providers
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_CREDENTIALS_JSON: str = ""
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""
    SENDGRID_API_KEY: str = ""
    SENDGRID_FROM_EMAIL: str = ""
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""

    # Optional server-side voice playback
    ELEVENLABS_API_KEY: str = ""
    ELEVENLABS_VOICE_ID: str = "JBFqnCBsd6RMkjVDRZzb"
    ELEVENLABS_MODEL: str = "eleven_v3"

    # Indian language speech & translation (BHASHINI)
    BHASHINI_USER_ID: str = ""
    BHASHINI_API_KEY: str = ""
    BHASHINI_INFERENCE_API_KEY: str = ""
    BHASHINI_PIPELINE_URL: str = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"

    # Google OAuth 2.0 (Continue with Google)
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = ""

    @model_validator(mode="after")
    def _normalize_deployment_settings(self) -> "Settings":
        url = (self.DATABASE_URL or "").strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg2://" + url[len("postgres://") :]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg2://" + url[len("postgresql://") :]

        if url.startswith("postgresql"):
            parsed = urlparse(url)
            host = (parsed.hostname or "").lower()
            is_supabase = host.endswith(".supabase.co") or host.endswith(".supabase.com")
            if is_supabase and "sslmode=" not in parsed.query.lower():
                sep = "&" if "?" in url else "?"
                url = f"{url}{sep}sslmode=require"
        self.DATABASE_URL = url

        if len(self.SECRET_KEY.strip()) < 32 or self.SECRET_KEY.lower().startswith(
            ("change", "replace", "your", "pillsync-dev")
        ):
            if self.is_production:
                raise ValueError("Configure a private signing key of at least 32 characters in SECRET_KEY.")
            # Local development only. Never sign live sessions using a published placeholder.
            self.SECRET_KEY = secrets.token_urlsafe(48)

        if not self.demo_enabled:
            self.AUTO_SEED_DEMO = False
        return self

    @property
    def demo_enabled(self) -> bool:
        # Public demo credentials (including admin) belong only in a local sandbox.
        return self.is_sqlite and not self.is_production

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in ("production", "prod")

    @property
    def cors_origin_list(self) -> List[str]:
        origins: list[str] = []
        for raw in self.CORS_ORIGINS.split(","):
            clean = raw.strip().rstrip("/")
            if clean and clean not in origins:
                origins.append(clean)
        frontend = (self.FRONTEND_URL or "").strip().rstrip("/")
        if frontend and frontend not in origins:
            origins.append(frontend)
        return origins

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def fcm_configured(self) -> bool:
        return bool(self.FIREBASE_CREDENTIALS_PATH or self.FIREBASE_CREDENTIALS_JSON)

    @property
    def twilio_configured(self) -> bool:
        return bool(self.TWILIO_ACCOUNT_SID and self.TWILIO_AUTH_TOKEN and self.TWILIO_FROM_NUMBER)

    @property
    def sendgrid_configured(self) -> bool:
        return bool(self.SENDGRID_API_KEY and self.SENDGRID_FROM_EMAIL)

    @property
    def whatsapp_configured(self) -> bool:
        return bool(self.WHATSAPP_ACCESS_TOKEN and self.WHATSAPP_PHONE_NUMBER_ID)

    @property
    def bhashini_configured(self) -> bool:
        return bool(self.BHASHINI_USER_ID and self.BHASHINI_API_KEY)

    @property
    def supabase_auth_enabled(self) -> bool:
        # Never silently use local passwords on a production deployment.
        return self.is_production or (not self.is_sqlite and bool(self.SUPABASE_URL))

    @property
    def supabase_auth_configured(self) -> bool:
        return bool(self.supabase_configured and self.SUPABASE_PUBLISHABLE_KEY)

    @property
    def supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL and self.SUPABASE_SERVICE_ROLE_KEY)

    @property
    def gemini_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY)

    @property
    def google_oauth_configured(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

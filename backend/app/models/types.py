import uuid
from datetime import datetime, timezone
from sqlalchemy import JSON, String
from sqlalchemy.dialects.postgresql import JSONB


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


UUIDString = String(36)
JSONType = JSON().with_variant(JSONB(), "postgresql")

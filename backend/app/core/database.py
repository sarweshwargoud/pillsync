from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


def _build_engine():
    connect_args = {"check_same_thread": False} if settings.is_sqlite else {"connect_timeout": 8}
    kwargs = {"pool_pre_ping": not settings.is_sqlite, "future": True}
    if not settings.is_sqlite:
        kwargs["pool_recycle"] = 300
    engine = create_engine(
        settings.DATABASE_URL,
        connect_args=connect_args,
        **kwargs,
    )
    if settings.is_sqlite:
        @event.listens_for(engine, "connect")
        def set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

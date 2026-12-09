from datetime import datetime
from typing import Optional
from sqlalchemy import DateTime, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.types import JSONType, UUIDString, generate_uuid, utc_now


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    actor_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    patient_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    target_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    target_id: Mapped[Optional[str]] = mapped_column(UUIDString, nullable=True)
    source: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    previous_values: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    updated_values: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    details: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    actor: Mapped[Optional["Profile"]] = relationship(foreign_keys=[actor_id], lazy="joined")

    __table_args__ = (
        Index("ix_audit_logs_created", "created_at"),
        Index("ix_audit_logs_actor", "actor_id"),
        Index("ix_audit_logs_patient_created", "patient_id", "created_at"),
        Index("ix_audit_logs_action_created", "action", "created_at"),
    )

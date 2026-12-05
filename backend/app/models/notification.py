from datetime import datetime
from typing import Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.types import UUIDString, generate_uuid, utc_now


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    notification_type: Mapped[str] = mapped_column(String(30), nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    related_patient_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True)
    related_medication_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=True)
    dedupe_key: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        CheckConstraint(
            "notification_type IN ('reminder', 'missed_dose', 'refill', 'prescription_expiry', 'caregiver', 'system', 'emergency')",
            name="ck_notifications_type",
        ),
        Index("ix_notifications_user_created", "user_id", "created_at"),
        Index("ix_notifications_type_created", "notification_type", "created_at"),
        Index("ix_notifications_patient", "related_patient_id"),
        Index("ix_notifications_med", "related_medication_id"),
    )


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    user_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), primary_key=True)
    in_app_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    push_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    email_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sms_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    whatsapp_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reminder_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    missed_dose_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    refill_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    caregiver_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    fcm_device_token: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    user: Mapped["Profile"] = relationship(back_populates="notification_preferences")


class NotificationDelivery(Base):
    __tablename__ = "notification_deliveries"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    notification_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    channel: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    detail: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    user: Mapped["Profile"] = relationship(foreign_keys=[user_id], lazy="joined")

    __table_args__ = (
        CheckConstraint("channel IN ('in_app', 'push', 'email', 'sms', 'whatsapp')", name="ck_deliveries_channel"),
        CheckConstraint("status IN ('delivered', 'not_configured', 'failed', 'suppressed')", name="ck_deliveries_status"),
        Index("ix_notification_deliveries_created", "created_at"),
        Index("ix_notification_deliveries_notification", "notification_id"),
        Index("ix_notification_deliveries_user", "user_id"),
    )


class SystemSettings(Base):
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    missed_dose_grace_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    reminder_window_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    low_stock_alerts_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    expiry_alerts_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    caregiver_missed_alerts_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        CheckConstraint("id = 1", name="ck_system_settings_singleton"),
        CheckConstraint("missed_dose_grace_minutes BETWEEN 15 AND 720", name="ck_system_settings_grace"),
        CheckConstraint("reminder_window_minutes BETWEEN 5 AND 180", name="ck_system_settings_window"),
    )

from datetime import datetime
from typing import Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.types import JSONType, UUIDString, generate_uuid, utc_now


class PatientPreference(Base):
    __tablename__ = "patient_preferences"

    patient_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), primary_key=True
    )
    preferred_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    senior_mode_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    font_size: Mapped[str] = mapped_column(String(20), nullable=False, default="normal")
    contrast_preference: Mapped[str] = mapped_column(String(20), nullable=False, default="standard")
    voice_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    management_preference: Mapped[str] = mapped_column(
        String(30), nullable=False, default="independent", server_default="independent"
    )
    quiet_hours_start: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    quiet_hours_end: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    escalation_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    __table_args__ = (
        CheckConstraint("font_size IN ('normal', 'large', 'extra_large')", name="ck_patient_pref_font"),
        CheckConstraint("contrast_preference IN ('standard', 'high')", name="ck_patient_pref_contrast"),
        CheckConstraint(
            "management_preference IN ('independent', 'caregiver_assisted', 'both')",
            name="ck_patient_pref_mgmt",
        ),
    )


class CaregiverPermission(Base):
    __tablename__ = "caregiver_permissions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    caregiver_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    permission_type: Mapped[str] = mapped_column(String(40), nullable=False)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_caregiver_perms_patient_caregiver", "patient_id", "caregiver_id"),
    )


class PatientConsent(Base):
    __tablename__ = "patient_consents"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    caregiver_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    consent_type: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="granted")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        CheckConstraint("status IN ('granted', 'revoked')", name="ck_patient_consent_status"),
        Index("ix_patient_consents_patient_cg", "patient_id", "caregiver_id"),
    )


class VoiceInteraction(Base):
    """Stores parsed voice transcripts and intents only; raw audio recordings are not stored."""

    __tablename__ = "voice_interactions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    recognized_intent: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    interaction_status: Mapped[str] = mapped_column(String(30), nullable=False, default="completed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        Index("ix_voice_interactions_patient_created", "patient_id", "created_at"),
    )


class MedicationScheduleVersion(Base):
    __tablename__ = "medication_schedule_versions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False
    )
    schedule_data: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    effective_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        Index("ix_med_sched_versions_med_eff", "medication_id", "effective_from"),
    )


class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False
    )
    transaction_type: Mapped[str] = mapped_column(String(30), nullable=False)
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "transaction_type IN ('initial', 'purchase', 'consumption', 'manual_adjustment', 'refill')",
            name="ck_inventory_tx_type",
        ),
        Index("ix_inventory_tx_med_created", "medication_id", "created_at"),
    )


class NotificationDeliveryLog(Base):
    __tablename__ = "notification_delivery_logs"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    notification_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False
    )
    channel: Mapped[str] = mapped_column(String(20), nullable=False)
    delivery_status: Mapped[str] = mapped_column(String(30), nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    detail: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "channel IN ('in_app', 'push', 'email', 'sms', 'whatsapp')",
            name="ck_delivery_logs_channel",
        ),
        Index("ix_notif_delivery_logs_notif", "notification_id"),
    )


class PrescriptionVerification(Base):
    __tablename__ = "prescription_verifications"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    prescription_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("prescriptions.id", ondelete="CASCADE"), nullable=False
    )
    extracted_data: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    verification_status: Mapped[str] = mapped_column(String(30), nullable=False, default="needs_review")
    verified_by: Mapped[Optional[str]] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('needs_review', 'verified', 'rejected')",
            name="ck_rx_verif_status",
        ),
        Index("ix_rx_verif_prescription", "prescription_id"),
    )


class SyncQueue(Base):
    __tablename__ = "sync_queue"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    client_event_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    event_payload: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    sync_status: Mapped[str] = mapped_column(String(20), nullable=False, default="synced")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("user_id", "client_event_id", name="uq_sync_queue_user_event"),
        Index("ix_sync_queue_user_created", "user_id", "created_at"),
    )

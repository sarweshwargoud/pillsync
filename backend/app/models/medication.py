from datetime import date, datetime
from typing import Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.types import JSONType, UUIDString, generate_uuid, utc_now


class Prescription(Base):
    __tablename__ = "prescriptions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    uploaded_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    verified_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    file_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    file_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    mime_type: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    extracted_data: Mapped[Optional[dict]] = mapped_column(JSONType, nullable=True)
    verification_status: Mapped[str] = mapped_column(String(30), nullable=False, default="pending")
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('pending', 'processing', 'needs_review', 'verified', 'failed', 'rejected')",
            name="ck_prescriptions_status",
        ),
        Index("ix_prescriptions_patient_uploaded", "patient_id", "uploaded_at"),
    )


class Medication(Base):
    __tablename__ = "medications"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False, default="Others")
    image_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    dosage: Mapped[str] = mapped_column(String(60), nullable=False, default="")
    dose_quantity: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    unit: Mapped[str] = mapped_column(String(30), nullable=False, default="tablet")
    quantity_available: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    initial_quantity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    frequency: Mapped[str] = mapped_column(String(30), nullable=False, default="once_daily")
    start_date: Mapped[date] = mapped_column(Date, nullable=False, default=lambda: utc_now().date())
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    food_instructions: Mapped[str] = mapped_column(String(30), nullable=False, default="any")
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prescription_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("prescriptions.id", ondelete="SET NULL"), nullable=True)
    low_stock_days: Mapped[int] = mapped_column(Integer, nullable=False, default=7)
    refill_lead_days: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    verified_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    patient: Mapped["Profile"] = relationship(back_populates="medications", foreign_keys=[patient_id])
    schedules: Mapped[list["MedicationSchedule"]] = relationship(back_populates="medication", cascade="all, delete-orphan")
    dose_logs: Mapped[list["DoseLog"]] = relationship(back_populates="medication", cascade="all, delete-orphan")
    inventory: Mapped[Optional["MedicineInventory"]] = relationship(
        back_populates="medication", cascade="all, delete-orphan", uselist=False
    )
    refill_prediction: Mapped[Optional["RefillPrediction"]] = relationship(
        back_populates="medication", cascade="all, delete-orphan", uselist=False
    )

    __table_args__ = (
        CheckConstraint(
            "category IN ('Blood Pressure', 'Diabetes', 'Thyroid', 'Antibiotics', 'Vitamins', 'Heart', 'Others')",
            name="ck_medications_category",
        ),
        CheckConstraint("dose_quantity > 0", name="ck_medications_dose_qty"),
        CheckConstraint("quantity_available >= 0", name="ck_medications_qty_avail"),
        CheckConstraint("initial_quantity >= 0", name="ck_medications_init_qty"),
        CheckConstraint(
            "frequency IN ('once_daily', 'twice_daily', 'three_times_daily', 'four_times_daily', 'weekly', 'as_needed', 'custom')",
            name="ck_medications_frequency",
        ),
        CheckConstraint(
            "food_instructions IN ('before_food', 'after_food', 'with_food', 'empty_stomach', 'any')",
            name="ck_medications_food",
        ),
        CheckConstraint("low_stock_days >= 0", name="ck_medications_low_stock"),
        CheckConstraint("refill_lead_days >= 0", name="ck_medications_refill_lead"),
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_medications_dates"),
        Index("ix_medications_patient_created", "patient_id", "created_at"),
        Index("ix_medications_prescription", "prescription_id"),
    )


class MedicationSchedule(Base):
    __tablename__ = "medication_schedules"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    time_of_day: Mapped[str] = mapped_column(String(8), nullable=False)  # HH:MM:SS
    days_of_week: Mapped[list[int]] = mapped_column(JSONType, nullable=False, default=lambda: [0, 1, 2, 3, 4, 5, 6])
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    medication: Mapped["Medication"] = relationship(back_populates="schedules")

    __table_args__ = (
        UniqueConstraint("medication_id", "time_of_day", name="uq_schedule_med_time"),
        Index("ix_medication_schedules_patient", "patient_id"),
    )


class DoseLog(Base):
    __tablename__ = "dose_logs"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False)
    schedule_id: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("medication_schedules.id", ondelete="SET NULL"), nullable=True)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    actual_time: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    snoozed_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    quantity_consumed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="patient")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    medication: Mapped["Medication"] = relationship(back_populates="dose_logs")

    __table_args__ = (
        UniqueConstraint("medication_id", "scheduled_for", name="uq_dose_logs_med_scheduled"),
        CheckConstraint("status IN ('taken', 'missed', 'snoozed', 'unconfirmed')", name="ck_dose_logs_status"),
        CheckConstraint("source IN ('patient', 'caregiver', 'system')", name="ck_dose_logs_source"),
        Index("ix_dose_logs_patient_time", "patient_id", "scheduled_for"),
        Index("ix_dose_logs_schedule", "schedule_id"),
        Index("ix_dose_logs_status_time", "status", "scheduled_for"),
    )


class MedicineInventory(Base):
    __tablename__ = "medicine_inventory"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, unique=True)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    quantity_available: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    initial_quantity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    low_stock_days: Mapped[int] = mapped_column(Integer, nullable=False, default=7)
    refill_lead_days: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    last_refill_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    medication: Mapped["Medication"] = relationship(back_populates="inventory")

    __table_args__ = (
        CheckConstraint("quantity_available >= 0", name="ck_inventory_qty_avail"),
        CheckConstraint("initial_quantity >= 0", name="ck_inventory_init_qty"),
        Index("ix_medicine_inventory_patient", "patient_id"),
    )


class StockAdjustment(Base):
    __tablename__ = "stock_adjustments"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    change_amount: Mapped[float] = mapped_column(Float, nullable=False)
    reason: Mapped[str] = mapped_column(String(30), nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        CheckConstraint("change_amount <> 0", name="ck_stock_adj_nonzero"),
        CheckConstraint("reason IN ('initial', 'refill', 'manual_adjustment')", name="ck_stock_adj_reason"),
        Index("ix_stock_adjustments_med_created", "medication_id", "created_at"),
        Index("ix_stock_adjustments_patient_created", "patient_id", "created_at"),
    )


class RefillPrediction(Base):
    __tablename__ = "refill_predictions"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    medication_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, unique=True)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    scheduled_daily_use: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    observed_daily_use: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    daily_use: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    basis: Mapped[str] = mapped_column(String(20), nullable=False, default="none")
    days_remaining: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    depletion_date: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    recommended_refill_date: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="no_schedule")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    medication: Mapped["Medication"] = relationship(back_populates="refill_prediction")

    __table_args__ = (
        CheckConstraint("basis IN ('observed', 'scheduled', 'none')", name="ck_refill_basis"),
        CheckConstraint("status IN ('ok', 'low', 'critical', 'out', 'no_schedule')", name="ck_refill_status"),
        Index("ix_refill_predictions_patient", "patient_id"),
    )

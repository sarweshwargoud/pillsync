from datetime import date, datetime
from typing import Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.types import JSONType, UUIDString, generate_uuid, utc_now


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    avatar_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    user_roles: Mapped[list["UserRole"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="selectin"
    )
    medications: Mapped[list["Medication"]] = relationship(
        back_populates="patient", cascade="all, delete-orphan", foreign_keys="Medication.patient_id"
    )
    notification_preferences: Mapped[Optional["NotificationPreference"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )

    __table_args__ = (
        Index("ix_profiles_created_at", "created_at"),
    )

    @property
    def role_names(self) -> list[str]:
        return [r.role for r in (self.user_roles or [])]

    @property
    def roles(self) -> list[str]:
        return self.role_names

    @property
    def primary_role(self) -> str:
        roles = self.role_names
        return roles[0] if roles else "patient"


class UserRole(Base):
    __tablename__ = "user_roles"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    user: Mapped["Profile"] = relationship(back_populates="user_roles")

    __table_args__ = (
        UniqueConstraint("user_id", "role", name="uq_user_roles_user_role"),
        CheckConstraint("role IN ('patient', 'caregiver', 'admin')", name="ck_user_roles_role"),
        Index("ix_user_roles_role", "role"),
    )


class CaregiverAssignment(Base):
    __tablename__ = "caregiver_assignments"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    caregiver_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[str] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    can_manage_stock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    permissions: Mapped[Optional[list[str]]] = mapped_column(JSONType, nullable=True)
    relationship_label: Mapped[Optional[str]] = mapped_column("relationship", String(80), nullable=True)
    assigned_by: Mapped[Optional[str]] = mapped_column(UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    removed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    caregiver: Mapped["Profile"] = relationship(foreign_keys=[caregiver_id], lazy="joined")
    patient: Mapped["Profile"] = relationship(foreign_keys=[patient_id], lazy="joined")

    @property
    def relationship(self) -> Optional[str]:
        return self.relationship_label

    @property
    def is_active(self) -> bool:
        return self.status == "active"

    __table_args__ = (
        UniqueConstraint("caregiver_id", "patient_id", name="uq_caregiver_patient"),
        CheckConstraint("status IN ('active', 'removed')", name="ck_assignment_status"),
        CheckConstraint("caregiver_id <> patient_id", name="ck_assignment_not_self"),
        Index("ix_caregiver_assignments_patient_status", "patient_id", "status"),
        Index("ix_caregiver_assignments_caregiver_status", "caregiver_id", "status"),
    )


class CaregiverInvitation(Base):
    __tablename__ = "caregiver_invitations"

    id: Mapped[str] = mapped_column(UUIDString, primary_key=True, default=generate_uuid)
    direction: Mapped[str] = mapped_column(String(30), nullable=False, default="caregiver_to_patient")
    inviter_user_id: Mapped[str] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    invitee_user_id: Mapped[Optional[str]] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    invitee_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    invitee_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    invitee_phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    invitation_token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    patient_id: Mapped[Optional[str]] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    caregiver_id: Mapped[Optional[str]] = mapped_column(
        UUIDString, ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    relationship_label: Mapped[Optional[str]] = mapped_column("relationship", String(80), nullable=True)
    requested_permissions: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    invitation_status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    inviter: Mapped["Profile"] = relationship(foreign_keys=[inviter_user_id], lazy="joined")
    patient: Mapped[Optional["Profile"]] = relationship(foreign_keys=[patient_id], lazy="joined")
    caregiver: Mapped[Optional["Profile"]] = relationship(foreign_keys=[caregiver_id], lazy="joined")

    @property
    def relationship(self) -> Optional[str]:
        return self.relationship_label

    __table_args__ = (
        CheckConstraint(
            "direction IN ('patient_to_caregiver', 'caregiver_to_patient')",
            name="ck_cg_invite_direction",
        ),
        CheckConstraint(
            "invitation_status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled', 'revoked')",
            name="ck_cg_invite_status",
        ),
        Index("ix_cg_invitations_inviter", "inviter_user_id"),
        Index("ix_cg_invitations_email", "invitee_email"),
        Index("ix_cg_invitations_phone", "invitee_phone"),
        Index("ix_cg_invitations_status", "invitation_status"),
        Index("ix_cg_invitations_patient", "patient_id"),
        Index("ix_cg_invitations_caregiver", "caregiver_id"),
    )

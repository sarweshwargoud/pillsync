from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.core.permissions import effective_permissions, normalize_permissions
from app.schemas.auth import ProfileSchema


class CaregiverAssignmentCreate(BaseModel):
    caregiver_id: str
    patient_id: str
    relationship: Optional[str] = Field(default=None, max_length=80)
    can_manage_stock: bool = False
    permissions: Optional[list[str]] = None


class AssignPatientByEmailRequest(BaseModel):
    patient_email: EmailStr
    relationship: Optional[str] = Field(default=None, max_length=80)
    can_manage_stock: bool = False


class PatientInviteRequest(BaseModel):
    patient_email: Optional[EmailStr] = None
    patient_phone: Optional[str] = Field(default=None, max_length=40)
    relationship: Optional[str] = Field(default=None, max_length=80)
    can_manage_stock: bool = False
    permissions: Optional[list[str]] = None
    message: Optional[str] = Field(default=None, max_length=500)


class AcceptPatientInviteRequest(BaseModel):
    token: str = Field(min_length=10)


class CaregiverAssignmentUpdate(BaseModel):
    can_manage_stock: Optional[bool] = None
    permissions: Optional[list[str]] = None
    status: Optional[Literal["active", "removed"]] = None
    relationship: Optional[str] = Field(default=None, max_length=80)


class CaregiverBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    full_name: str
    email: str
    phone: Optional[str] = None


class CaregiverAssignmentSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    caregiver_id: str
    patient_id: str
    status: str
    is_active: bool = True
    can_manage_stock: bool
    permissions: list[str] = Field(default_factory=list)
    relationship: Optional[str] = None
    assigned_by: Optional[str] = None
    assigned_at: datetime
    created_at: datetime
    removed_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None
    last_activity: Optional[datetime] = None
    caregiver: Optional[CaregiverBrief] = None
    patient: Optional[ProfileSchema] = None

    @model_validator(mode="before")
    @classmethod
    def _coerce_permissions(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            # ORM instance: compute normalized effective permissions lazily
            raw_perms = getattr(data, "permissions", None)
            computed = effective_permissions(data) if raw_perms is None else normalize_permissions(
                raw_perms, can_manage_stock=getattr(data, "can_manage_stock", False)
            )
            return {
                "id": data.id,
                "caregiver_id": data.caregiver_id,
                "patient_id": data.patient_id,
                "status": data.status,
                "is_active": data.is_active,
                "can_manage_stock": data.can_manage_stock,
                "permissions": computed,
                "relationship": data.relationship,
                "assigned_by": data.assigned_by,
                "assigned_at": data.assigned_at,
                "created_at": data.created_at,
                "removed_at": data.removed_at,
                "revoked_at": getattr(data, "revoked_at", None),
                "last_activity": getattr(data, "last_activity", None),
                "caregiver": data.caregiver,
                "patient": data.patient,
            }
        return data

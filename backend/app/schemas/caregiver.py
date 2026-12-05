from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.auth import ProfileSchema


class CaregiverAssignmentCreate(BaseModel):
    caregiver_id: str
    patient_id: str
    relationship: Optional[str] = Field(default=None, max_length=80)
    can_manage_stock: bool = False


class CaregiverAssignmentUpdate(BaseModel):
    can_manage_stock: Optional[bool] = None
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
    relationship: Optional[str] = None
    assigned_by: Optional[str] = None
    assigned_at: datetime
    created_at: datetime
    removed_at: Optional[datetime] = None
    caregiver: Optional[CaregiverBrief] = None
    patient: Optional[ProfileSchema] = None

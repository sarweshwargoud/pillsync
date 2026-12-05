from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.auth import AppRole, ProfileSchema, UserRoleSchema


class AdminUserSchema(ProfileSchema):
    user_roles: list[UserRoleSchema] = []
    roles: list[str] = []


class AdminUserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=40)
    is_active: Optional[bool] = None
    role: Optional[AppRole] = None


class ActorBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    full_name: str
    email: str


class AuditLogSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    actor_id: Optional[str] = None
    action: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    details: dict[str, Any] = {}
    created_at: datetime
    actor: Optional[ActorBrief] = None


class SystemSettingsSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    missed_dose_grace_minutes: int
    reminder_window_minutes: int
    low_stock_alerts_enabled: bool
    expiry_alerts_enabled: bool
    caregiver_missed_alerts_enabled: bool
    updated_by: Optional[str] = None
    updated_at: datetime


class SystemSettingsUpdate(BaseModel):
    missed_dose_grace_minutes: int = Field(ge=15, le=720)
    reminder_window_minutes: int = Field(ge=5, le=180)
    low_stock_alerts_enabled: bool
    expiry_alerts_enabled: bool
    caregiver_missed_alerts_enabled: bool


class DeliveryLogUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    full_name: str
    email: str


class NotificationDeliverySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    notification_id: str
    user_id: str
    channel: str
    status: str
    detail: Optional[str] = None
    created_at: datetime
    user: Optional[DeliveryLogUser] = None

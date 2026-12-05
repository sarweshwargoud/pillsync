from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class NotificationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    title: str
    message: str
    notification_type: str
    is_read: bool
    related_patient_id: Optional[str] = None
    related_medication_id: Optional[str] = None
    dedupe_key: Optional[str] = None
    created_at: datetime


class NotificationReadUpdate(BaseModel):
    is_read: bool = True


class NotificationPreferencesSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: str
    in_app_enabled: bool
    push_enabled: bool
    email_enabled: bool
    sms_enabled: bool
    whatsapp_enabled: bool = False
    reminder_alerts: bool
    missed_dose_alerts: bool
    refill_alerts: bool
    caregiver_alerts: bool
    fcm_device_token: Optional[str] = None
    updated_at: datetime


class NotificationPreferencesUpdate(BaseModel):
    in_app_enabled: Optional[bool] = None
    push_enabled: Optional[bool] = None
    email_enabled: Optional[bool] = None
    sms_enabled: Optional[bool] = None
    whatsapp_enabled: Optional[bool] = None
    reminder_alerts: Optional[bool] = None
    missed_dose_alerts: Optional[bool] = None
    refill_alerts: Optional[bool] = None
    caregiver_alerts: Optional[bool] = None
    fcm_device_token: Optional[str] = Field(default=None, max_length=512)

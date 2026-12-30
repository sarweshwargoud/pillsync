from datetime import datetime
from uuid import UUID
from typing import Annotated, Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


FontSizeType = Literal["normal", "large", "extra_large"]
ContrastType = Literal["standard", "high"]
ManagementPrefType = Literal["independent", "caregiver_assisted", "both"]


class PatientPreferencesSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    patient_id: str
    preferred_language: str = "en"
    senior_mode_enabled: bool = False
    font_size: FontSizeType = "normal"
    contrast_preference: ContrastType = "standard"
    voice_enabled: bool = True
    onboarding_completed: bool = False
    management_preference: ManagementPrefType = "independent"
    quiet_hours_start: Optional[str] = None
    quiet_hours_end: Optional[str] = None
    escalation_enabled: bool = True
    updated_at: datetime


class PatientPreferencesUpdate(BaseModel):
    preferred_language: Optional[str] = Field(default=None, min_length=2, max_length=16)
    senior_mode_enabled: Optional[bool] = None
    font_size: Optional[FontSizeType] = None
    contrast_preference: Optional[ContrastType] = None
    voice_enabled: Optional[bool] = None
    onboarding_completed: Optional[bool] = None
    management_preference: Optional[ManagementPrefType] = None
    quiet_hours_start: Optional[str] = Field(default=None, pattern=r"^(\d{2}:\d{2})?$")
    quiet_hours_end: Optional[str] = Field(default=None, pattern=r"^(\d{2}:\d{2})?$")
    escalation_enabled: Optional[bool] = None


PreviousQuestions = list[Annotated[str, Field(min_length=1, max_length=2000)]]


class VoiceInteractRequest(BaseModel):
    previous_questions: PreviousQuestions = Field(default_factory=list, max_length=3)
    chat_id: Optional[UUID] = None
    transcript: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", max_length=16)
    confirm_action: Optional[bool] = None
    target_medication_id: Optional[str] = None
    target_scheduled_for: Optional[datetime] = None


class VoiceActionCandidate(BaseModel):
    action_type: Literal["taken", "missed", "snooze", "change_language", "none"] = "none"
    medication_id: Optional[str] = None
    medication_name: Optional[str] = None
    schedule_id: Optional[str] = None
    scheduled_for: Optional[str] = None
    current_status: Optional[str] = None
    already_recorded: bool = False
    requires_confirmation: bool = False
    target_language: Optional[str] = None
    candidates: list[dict[str, Any]] = Field(default_factory=list)


class VoiceInteractResponse(BaseModel):
    chat_saved: Optional[bool] = None
    reply: str
    language: str
    recognized_intent: str
    interaction_status: str
    spoken_text: str
    audio_base64: Optional[str] = None
    tts_provider: str = "browser_fallback"
    action_result: Optional[VoiceActionCandidate] = None
    updated_language: Optional[str] = None


class VoiceInteractionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    patient_id: str
    language: str
    recognized_intent: Optional[str] = None
    transcript: Optional[str] = None
    interaction_status: str
    created_at: datetime


class ScheduleVersionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    schedule_data: dict[str, Any]
    effective_from: datetime
    effective_until: Optional[datetime] = None
    created_at: datetime


class PrescriptionVerificationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    prescription_id: str
    extracted_data: Optional[dict[str, Any]] = None
    verification_status: str
    verified_by: Optional[str] = None
    verified_at: Optional[datetime] = None
    created_at: datetime


class PatientConsentCreate(BaseModel):
    caregiver_id: str
    consent_type: str = Field(min_length=2, max_length=40)
    status: Literal["granted", "revoked"] = "granted"


class PatientConsentSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    patient_id: str
    caregiver_id: str
    consent_type: str
    status: str
    created_at: datetime


class CaregiverPermissionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    caregiver_id: str
    patient_id: str
    permission_type: str
    granted_at: datetime
    revoked_at: Optional[datetime] = None


class SyncEventInput(BaseModel):
    client_event_id: str = Field(min_length=4, max_length=80)
    event_type: Literal["dose_taken", "dose_missed", "dose_snoozed", "preference_update"]
    event_payload: dict[str, Any]
    created_at: Optional[datetime] = None


class SyncPushRequest(BaseModel):
    events: list[SyncEventInput] = Field(default_factory=list, max_length=100)


class SyncQueueItemSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    client_event_id: Optional[str] = None
    event_type: str
    event_payload: dict[str, Any]
    sync_status: str
    created_at: datetime
    synced_at: Optional[datetime] = None


class InventoryTransactionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    transaction_type: str
    quantity: float
    note: Optional[str] = None
    created_at: datetime

from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


InvitationDirection = Literal["patient_to_caregiver", "caregiver_to_patient"]
InvitationStatus = Literal["pending", "accepted", "rejected", "expired", "cancelled", "revoked"]


class InvitationCreateRequest(BaseModel):
    direction: Optional[InvitationDirection] = None
    invitee_name: Optional[str] = Field(default=None, max_length=120)
    invitee_email: Optional[EmailStr] = None
    invitee_phone: Optional[str] = Field(default=None, max_length=40)
    relationship: Optional[str] = Field(default=None, max_length=80)
    requested_permissions: Optional[list[str]] = None
    can_manage_stock: Optional[bool] = None
    message: Optional[str] = Field(default=None, max_length=500)
    expires_in_days: int = Field(default=7, ge=1, le=30)

    @model_validator(mode="after")
    def _validate_contact(self) -> "InvitationCreateRequest":
        email = str(self.invitee_email).strip() if self.invitee_email else ""
        phone = (self.invitee_phone or "").strip()
        if not email and not phone:
            raise ValueError("Please enter an email address or phone number.")
        return self


class InvitationTokenActionRequest(BaseModel):
    token: str = Field(min_length=10)


class CaregiverInvitationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    direction: str
    inviter_user_id: str
    inviter_name: Optional[str] = None
    inviter_email: Optional[str] = None
    inviter_role: Optional[str] = None
    invitee_user_id: Optional[str] = None
    invitee_name: Optional[str] = None
    invitee_email: Optional[str] = None
    invitee_phone: Optional[str] = None
    patient_id: Optional[str] = None
    caregiver_id: Optional[str] = None
    relationship: Optional[str] = None
    requested_permissions: list[str] = Field(default_factory=list)
    message: Optional[str] = None
    invitation_status: str
    expires_at: datetime
    accepted_at: Optional[datetime] = None
    responded_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class InvitationCreateResponse(BaseModel):
    ok: bool = True
    invitation: CaregiverInvitationSchema
    existing_account: bool
    invite_token: str
    invite_path: str
    invite_url: str
    email_sent: bool = False
    email_status: str = "not_configured"
    email_detail: Optional[str] = None
    sms_status: Optional[str] = None
    sms_detail: Optional[str] = None


class InvitationPreviewResponse(BaseModel):
    valid: bool = True
    invitation_id: Optional[str] = None
    direction: str
    inviter_name: str
    inviter_role: str
    caregiver_name: Optional[str] = None
    patient_name: Optional[str] = None
    patient_email: Optional[str] = None
    invitee_email: Optional[str] = None
    invitee_phone: Optional[str] = None
    relationship: Optional[str] = None
    requested_permissions: list[str] = Field(default_factory=list)
    can_manage_stock: bool = False
    message: Optional[str] = None
    invitation_status: str = "pending"
    expires_at: Optional[datetime] = None
    existing_patient: bool = False
    existing_account: bool = False

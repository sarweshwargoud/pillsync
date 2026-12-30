from datetime import date, datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.enhancements import PatientPreferencesSchema

AppRole = Literal["patient", "caregiver", "admin"]
SignupRole = Literal["patient", "caregiver"]


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: SignupRole = "patient"
    management_preference: Literal["independent", "caregiver_assisted", "both"] = "independent"
    timezone: str = "UTC"


class VerificationPending(BaseModel):
    verification_required: Literal[True] = True


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)
    role: Optional[AppRole] = None
    remember: bool = True


class RefreshRequest(BaseModel):
    refresh_token: str


class DemoRequest(BaseModel):
    timezone: str = "UTC"


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResendRequest(BaseModel):
    email: EmailStr
    role: AppRole


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=40)
    date_of_birth: Optional[date] = None
    timezone: Optional[str] = Field(default=None, max_length=64)


class UserRoleSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    role: str


class ProfileSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    avatar_url: Optional[str] = None
    timezone: str
    is_active: bool
    is_demo: bool
    created_at: datetime
    updated_at: datetime


class CurrentUserResponse(BaseModel):
    id: str
    email: str
    profile: ProfileSchema
    roles: list[str]
    preferences: Optional[PatientPreferencesSchema] = None


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: CurrentUserResponse


class GoogleExchangeRequest(BaseModel):
    code: str = Field(min_length=4)
    state: str = Field(min_length=10)
    timezone: str = "UTC"


class GoogleAuthResponse(TokenResponse):
    role: str
    is_new_user: bool = False
    next_path: Optional[str] = None

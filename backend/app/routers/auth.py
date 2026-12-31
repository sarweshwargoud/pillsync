import secrets
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    access_session,
    create_access_token,
    create_google_state_token,
    create_refresh_token,
    create_reset_token,
    decode_token,
    get_current_user,
    hash_password,
    oauth2_scheme,
    require_live_session,
    verify_password,
)
from app.models.audit import AuditLog
from app.models.enhancements import PatientPreference
from app.models.notification import NotificationPreference
from app.models.user import Profile, UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    CurrentUserResponse,
    DemoRequest,
    ForgotPasswordRequest,
    GoogleAuthResponse,
    GoogleExchangeRequest,
    LoginRequest,
    ProfileSchema,
    RefreshRequest,
    RegisterRequest,
    ResendRequest,
    ResetPasswordRequest,
    TokenResponse,
    VerificationPending,
)
from app.schemas.enhancements import PatientPreferencesSchema
from app.services import supabase_auth as provider
from app.services.demo_service import ensure_demo_accounts
from app.services.notification_service import _send_email, dispatch_notification
from app.services.google_auth_service import (
    build_google_authorize_url,
    fetch_google_userinfo,
    new_oauth_nonce,
    resolve_redirect_uri,
    sanitize_next_path,
)
from app.services.preference_service import get_or_create_patient_preferences

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _to_current_user(user: Profile, db: Session | None = None) -> CurrentUserResponse:
    pref_schema = None
    if db is not None and "patient" in user.role_names:
        pref = get_or_create_patient_preferences(db, user.id)
        db.commit()
        pref_schema = PatientPreferencesSchema.model_validate(pref)
    return CurrentUserResponse(
        id=user.id,
        email=user.email,
        profile=ProfileSchema.model_validate(user),
        roles=user.role_names,
        preferences=pref_schema,
    )


def _issue_tokens(
    user: Profile, remember: bool = True, db: Session | None = None, session_id: str | None = None,
) -> TokenResponse:
    if user.is_demo and not settings.demo_enabled:
        raise HTTPException(status_code=403, detail="Demo access is disabled.")
    role = user.primary_role
    sid = session_id or str(uuid4())
    access = create_access_token(user.id, role, {"roles": user.role_names, "sid": sid})
    refresh = create_refresh_token(user.id, role, session_id=sid, remember=remember)
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        token_type="bearer",
        user=_to_current_user(user, db=db),
    )


def _welcome_new_member(db: Session, user_id: str, role: str) -> None:
    # Only called when provisioning a new profile, after identity verification.
    dispatch_notification(
        db, user_id=user_id, notification_type="system", title="Welcome to PillSync",
        message=(
            "Start by adding your first medicine and choosing when to receive reminders."
            if role == "patient" else
            "Accept an invitation from a patient to see their shared schedule and alerts."
        ),
        dedupe_key=f"welcome:{user_id}",
    )


def _provider_tokens(db, session, requested_role=None, *, refresh=False):
    identity = session.get("user") or {}
    uid, email = provider.confirmed_identity(identity)
    if not session.get("access_token") or not session.get("refresh_token"):
        raise HTTPException(503, "The authentication provider did not return a session.")
    user = db.get(Profile, uid)
    if not user:
        if refresh or db.query(Profile.id).filter(Profile.email == email).first():
            raise HTTPException(403, "Account identity mismatch. Please contact support.")
        # User-editable metadata can only request the two public signup roles.
        data = identity.get("user_metadata") or {}
        role = data.get("signup_role", requested_role or "patient")
        if role not in ("patient", "caregiver") or requested_role not in (None, role):
            raise HTTPException(403, "Use the patient or caregiver login selected during signup.")
        if email.endswith("@pillsync.demo"):
            raise HTTPException(403, "Demo access is disabled.")
        tz = str(data.get("timezone") or "UTC")[:64]
        try:
            ZoneInfo(tz)
        except (ValueError, ZoneInfoNotFoundError):
            tz = "UTC"
        user = Profile(
            id=uid, email=email, full_name=str(data.get("full_name") or email.split("@")[0])[:100],
            password_hash=provider.PROVIDER_PASSWORD, timezone=tz, is_active=True, is_demo=False,
        )
        db.add(user)
        db.flush()
        db.add(UserRole(user_id=uid, role=role))
        db.add(NotificationPreference(user_id=uid))
        if role == "patient":
            pref = data.get("management_preference")
            db.add(PatientPreference(patient_id=uid, management_preference=(
                pref if pref in ("independent", "caregiver_assisted", "both") else "independent"
            )))
        db.add(AuditLog(actor_id=uid, action="user_created", target_type="user", target_id=uid,
                        details={"provider": "supabase", "role": role}))
        _welcome_new_member(db, uid, role)
        db.flush()
        db.refresh(user)
    if user.email.lower() != email or user.is_demo or not user.is_active or not user.role_names:
        raise HTTPException(403, "This account is unavailable. Contact support.")
    if requested_role and requested_role not in user.role_names:
        raise HTTPException(403, "Use the sign-in page for your assigned role.")
    if refresh and user.password_hash != provider.PROVIDER_PASSWORD:
        raise HTTPException(401, "Sign in to finish verifying this account.")
    if not refresh:
        # Only a verified sign-in with the same immutable ID and email retires the legacy hash.
        user.password_hash = provider.PROVIDER_PASSWORD
        db.add(AuditLog(actor_id=uid, action="login", target_type="user", target_id=uid,
                        details={"provider": "supabase", "role": requested_role or user.primary_role}))
        db.commit()
    return TokenResponse(access_token=session["access_token"], refresh_token=session["refresh_token"],
                         user=_to_current_user(user, db=db))


@router.post("/register", response_model=TokenResponse | VerificationPending, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if email.endswith("@pillsync.demo"):
        raise HTTPException(status_code=400, detail="Please use a personal email address.")
    if db.query(Profile).filter(Profile.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Try signing in.",
        )

    if settings.supabase_auth_enabled:
        result = provider.signup(payload)
        if not result.get("access_token"):
            return VerificationPending()
        return _provider_tokens(db, result, payload.role)

    user = Profile(
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        timezone=payload.timezone or "UTC",
        is_active=True,
        is_demo=False,
    )
    db.add(user)
    db.flush()

    # Public signup may only create patient or caregiver accounts
    db.add(UserRole(user_id=user.id, role=payload.role))
    db.add(NotificationPreference(user_id=user.id))
    if payload.role == "patient":
        db.add(PatientPreference(patient_id=user.id))
    _welcome_new_member(db, user.id, payload.role)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="user_created",
            target_type="user",
            target_id=user.id,
            details={"role": payload.role, "email": email},
        )
    )
    db.commit()
    db.refresh(user)
    return _issue_tokens(user, remember=True, db=db)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(Profile).filter(Profile.email == email).first()
    if settings.supabase_auth_enabled:
        if user and user.is_demo:
            raise HTTPException(403, "Demo access is disabled.")
        if user and user.password_hash != provider.PROVIDER_PASSWORD:
            if not user.is_active or not verify_password(payload.password, user.password_hash):
                raise HTTPException(401, provider.INVALID)
            if payload.role and payload.role not in user.role_names:
                raise HTTPException(403, "Use the sign-in page for your assigned role.")
            if provider.pending_import(user):
                raise HTTPException(403, provider.PENDING)
        return _provider_tokens(db, provider.password_login(email, payload.password), payload.role)

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact your administrator.",
        )

    if user.is_demo and not settings.demo_enabled:
        raise HTTPException(status_code=403, detail="Demo access is disabled.")
    roles = user.role_names
    if payload.role and payload.role not in roles:
        actual = roles[0] if roles else None
        role_labels = {"patient": "patient", "caregiver": "caregiver", "admin": "administrator"}
        msg = (
            f"This is a {role_labels.get(actual, actual)} account. Please use the {role_labels.get(actual, actual).title()} login instead."
            if actual
            else "This account has no role assigned yet. Contact your administrator."
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=msg)

    db.add(
        AuditLog(
            actor_id=user.id,
            action="login",
            target_type="user",
            target_id=user.id,
            details={"role": payload.role or user.primary_role},
        )
    )
    db.commit()
    return _issue_tokens(user, remember=payload.remember, db=db)


@router.post("/token", response_model=TokenResponse)
def oauth2_token(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """OAuth2 Password Flow token endpoint for Swagger UI and OAuth2 clients."""
    try:
        credentials = LoginRequest(email=form_data.username, password=form_data.password)
    except ValueError:
        raise HTTPException(401, provider.INVALID) from None
    return login(credentials, db)


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    if settings.supabase_auth_enabled and payload.refresh_token.count(".") != 2:
        return _provider_tokens(db, provider.refresh(payload.refresh_token), refresh=True)
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    session_id = require_live_session(db, decoded)
    user = db.get(Profile, str(decoded["sub"]))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated.")
    remember = bool(decoded.get("remember", True))
    return _issue_tokens(user, remember=remember, db=db, session_id=session_id)


@router.get("/me", response_model=CurrentUserResponse)
def get_me(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return _to_current_user(current_user, db=db)


@router.post("/logout")
def logout(
    current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
    session: dict = Depends(access_session),
):
    if "email" in session:
        provider.logout(token)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            action="logout",
            target_type="session",
            target_id=session["sid"],
            details={},
        )
    )
    db.commit()
    return {"ok": True}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.is_demo:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Passwords can't be changed on demo accounts.")
    if settings.supabase_auth_enabled:
        session = provider.password_login(current_user.email, payload.current_password)
        if provider.confirmed_identity(session["user"]) != (current_user.id, current_user.email.lower()):
            raise HTTPException(403, "Account identity mismatch.")
        provider.set_password(session["access_token"], payload.new_password)
        provider.logout(session["access_token"])
        return {"ok": True}
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your current password is incorrect")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}


@router.post("/resend")
def resend_verification(payload: ResendRequest):
    if not settings.supabase_auth_enabled:
        raise HTTPException(404, "Email verification is unavailable.")
    provider.resend(payload.email.strip().lower(), payload.role)
    return {"ok": True}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(Profile).filter(Profile.email == email).first()
    if settings.supabase_auth_enabled:
        if not email.endswith("@pillsync.demo"):
            provider.recover(email)
        return {"ok": True, "message": "If the account is eligible, a reset link will arrive by email."}
    if not settings.sendgrid_configured:
        raise HTTPException(status_code=503, detail="Password reset email is unavailable. Contact support.")
    if user and user.is_active and not user.is_demo:
        link = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={create_reset_token(user.id)}"
        _send_email(user.email, "Reset your password", f"Open this link within 30 minutes to reset your password.\n\n{link}")
    return {"ok": True, "message": "If the account is eligible, a reset link will arrive by email."}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    if settings.supabase_auth_enabled:
        uid, email = provider.user_for_token(payload.token)
        user = db.get(Profile, uid)
        if user and (user.email.lower() != email or user.is_demo or not user.is_active):
            raise HTTPException(403, "This account is unavailable.")
        provider.set_password(payload.token, payload.new_password)
        provider.logout(payload.token)
        if user:
            user.password_hash = provider.PROVIDER_PASSWORD
            db.commit()
        return {"ok": True}
    decoded = decode_token(payload.token, expected_type="password_reset")
    user = db.get(Profile, str(decoded["sub"]))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
    if user.is_demo:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Demo account passwords cannot be reset.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}


@router.post("/demo")
def setup_demo_accounts(payload: DemoRequest, db: Session = Depends(get_db)):
    if not settings.demo_enabled:
        raise HTTPException(status_code=403, detail="Demo setup is disabled.")
    result = ensure_demo_accounts(db, timezone_str=payload.timezone or "Asia/Kolkata")
    return {"ok": True, **result}


@router.get("/config")
def auth_config():
    return {
        "demo": settings.demo_enabled,
        "google": settings.google_oauth_configured,
        "supabase_auth": settings.supabase_auth_enabled and settings.supabase_auth_configured,
        "password_reset": settings.supabase_auth_configured if settings.supabase_auth_enabled else settings.sendgrid_configured,
    }


@router.get("/google/config")
def google_oauth_config():
    return {"enabled": settings.google_oauth_configured}


@router.get("/google/url")
def get_google_oauth_url(
    role: Literal["patient", "caregiver", "admin"] = Query(default="patient"),
    origin: Optional[str] = Query(default=None),
    next_path: Optional[str] = Query(default=None, alias="next"),
    remember: bool = Query(default=True),
    management_preference: Optional[Literal["independent", "caregiver_assisted", "both"]] = Query(default=None),
):
    redirect_uri = resolve_redirect_uri(origin)
    state = create_google_state_token(
        role=role,
        redirect_uri=redirect_uri,
        nonce=new_oauth_nonce(),
        next_path=sanitize_next_path(next_path),
        remember=remember,
        management_preference=management_preference,
    )
    auth_url = build_google_authorize_url(redirect_uri=redirect_uri, state=state)
    return {"auth_url": auth_url, "redirect_uri": redirect_uri}


@router.post("/google/exchange", response_model=GoogleAuthResponse)
def exchange_google_oauth(payload: GoogleExchangeRequest, db: Session = Depends(get_db)):
    state_data = decode_token(payload.state, expected_type="google_oauth_state")
    requested_role = str(state_data.get("role") or "patient")
    if requested_role not in ("patient", "caregiver", "admin"):
        requested_role = "patient"
    redirect_uri = str(state_data.get("redirect_uri") or resolve_redirect_uri(None))
    remember = bool(state_data.get("remember", True))
    next_path = sanitize_next_path(state_data.get("next_path"))
    mgmt_pref = state_data.get("management_preference")

    google_user = fetch_google_userinfo(code=payload.code, redirect_uri=redirect_uri)
    email = google_user["email"]
    user = db.query(Profile).filter(Profile.email == email).first()
    is_new_user = False

    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account has been deactivated. Contact your administrator.",
            )
        roles = user.role_names
        if requested_role not in roles:
            actual = roles[0] if roles else None
            role_labels = {"patient": "patient", "caregiver": "caregiver", "admin": "administrator"}
            msg = (
                f"This is a {role_labels.get(actual, actual)} account. Please use the {role_labels.get(actual, actual).title()} login instead."
                if actual
                else "This account has no role assigned yet. Contact your administrator."
            )
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=msg)
        if not user.avatar_url and google_user.get("picture"):
            user.avatar_url = google_user["picture"]
        db.add(
            AuditLog(
                actor_id=user.id,
                action="login",
                target_type="user",
                target_id=user.id,
                details={"provider": "google", "role": requested_role},
            )
        )
        db.commit()
        db.refresh(user)
    else:
        if requested_role == "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator accounts cannot be created with Google sign-up. Sign in with an existing admin account.",
            )
        is_new_user = True
        provider_id = provider.create_google_identity(email) if settings.supabase_auth_enabled else None
        user = Profile(
            id=provider_id or str(uuid4()),
            full_name=google_user["name"] or email.split("@")[0],
            email=email,
            password_hash=provider.PROVIDER_PASSWORD if provider_id else hash_password(secrets.token_urlsafe(32)),
            avatar_url=google_user.get("picture"),
            timezone=payload.timezone or "UTC",
            is_active=True,
            is_demo=False,
        )
        db.add(user)
        db.flush()

        db.add(UserRole(user_id=user.id, role=requested_role))
        db.add(NotificationPreference(user_id=user.id))
        _welcome_new_member(db, user.id, requested_role)
        if requested_role == "patient":
            db.add(
                PatientPreference(
                    patient_id=user.id,
                    management_preference=mgmt_pref if mgmt_pref in ("independent", "caregiver_assisted", "both") else "independent",
                )
            )
        db.add(
            AuditLog(
                actor_id=user.id,
                action="user_created",
                target_type="user",
                target_id=user.id,
                details={"provider": "google", "role": requested_role, "email": email},
            )
        )
        db.commit()
        db.refresh(user)

    tokens = _issue_tokens(user, remember=remember, db=db)
    return GoogleAuthResponse(
        **tokens.model_dump(),
        role=requested_role,
        is_new_user=is_new_user,
        next_path=next_path,
    )

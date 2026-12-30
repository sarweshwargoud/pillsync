from datetime import datetime, timedelta, timezone
from typing import Any, Optional
import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.services import supabase_auth

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(subject: str, role: str, extra: Optional[dict[str, Any]] = None) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(subject: str, role: str, session_id: str, remember: bool = True) -> str:
    now = datetime.now(timezone.utc)
    days = settings.REMEMBER_REFRESH_TOKEN_EXPIRE_DAYS if remember else settings.REFRESH_TOKEN_EXPIRE_DAYS
    expire = now + timedelta(days=days)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "type": "refresh",
        "sid": session_id,
        "remember": remember,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_reset_token(subject: str) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=30)
    payload = {
        "sub": subject,
        "type": "password_reset",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_google_state_token(
    *,
    role: str,
    redirect_uri: str,
    nonce: str,
    next_path: Optional[str] = None,
    remember: bool = True,
    management_preference: Optional[str] = None,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=10)
    payload: dict[str, Any] = {
        "sub": nonce,
        "type": "google_oauth_state",
        "role": role,
        "redirect_uri": redirect_uri,
        "next_path": next_path,
        "remember": bool(remember),
        "management_preference": management_preference,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_patient_invite_token(
    caregiver_id: str,
    caregiver_name: str,
    patient_email: str,
    relationship: Optional[str] = None,
    can_manage_stock: bool = False,
    expires_days: int = 7,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(days=expires_days)
    payload: dict[str, Any] = {
        "sub": caregiver_id,
        "type": "patient_invite",
        "caregiver_id": caregiver_id,
        "caregiver_name": caregiver_name,
        "patient_email": patient_email.strip().lower(),
        "relationship": (relationship or "").strip() or None,
        "can_manage_stock": bool(can_manage_stock),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str, expected_type: Optional[str] = None) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    if expected_type and payload.get("type") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject missing",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload


def require_live_session(db: Session, payload: dict[str, Any]) -> str:
    """Every refresh belongs to the original login, so sign-out revokes both tokens."""
    from app.models.audit import AuditLog

    sid = payload.get("sid")
    if not sid or db.query(AuditLog.id).filter_by(
        actor_id=payload["sub"], action="logout", target_type="session", target_id=sid,
    ).first():
        raise HTTPException(status_code=401, detail="Session ended. Please sign in again.")
    return sid


def access_session(token: str = Depends(oauth2_scheme)):
    if supabase_auth.is_provider_token(token):
        return supabase_auth.verified_session(token)
    return decode_token(token, expected_type="access")


def get_current_user(
    payload: dict = Depends(access_session),
    db: Session = Depends(get_db),
):
    from app.models.user import Profile

    require_live_session(db, payload)
    user_id = str(payload["sub"])
    user = db.get(Profile, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if "email" in payload and (
        user.email.lower() != payload["email"] or user.password_hash != supabase_auth.PROVIDER_PASSWORD
    ):
        raise HTTPException(401, "Please sign in through PillSync.")
    if user.is_demo and not settings.demo_enabled:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Demo access is disabled.")
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact your administrator.",
        )
    return user


def require_roles(*allowed_roles: str):
    def dependency(current_user=Depends(get_current_user)):
        user_roles = set(current_user.role_names)
        if not user_roles.intersection(allowed_roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return dependency

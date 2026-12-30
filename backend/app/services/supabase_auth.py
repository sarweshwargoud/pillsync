"""Supabase Auth REST client. Only the narrowly scoped account import uses admin credentials."""
from typing import Any
from uuid import UUID

import httpx
from fastapi import HTTPException
from jose import JWTError, jwt

from app.core.config import settings

PROVIDER_PASSWORD = "!supabase"
PENDING = "Check your email and verify your address before signing in."
INVALID = "Incorrect email or password."


def _request(method: str, path: str, *, data=None, token=None, admin=False, redirect=None) -> dict[str, Any]:
    if not settings.supabase_auth_configured:
        raise HTTPException(503, "Supabase Auth is missing server configuration.")
    base = settings.SUPABASE_URL.rstrip("/")
    key = settings.SUPABASE_SERVICE_ROLE_KEY if admin else settings.SUPABASE_PUBLISHABLE_KEY
    headers = {"apikey": key}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    elif admin and not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    url = f"{base}/auth/v1/{path}"
    if redirect:
        url = str(httpx.URL(url).copy_add_param("redirect_to", settings.FRONTEND_URL.rstrip("/") + redirect))
    try:
        response = httpx.request(method, url, json=data, headers=headers, timeout=15)
        body = response.json() if response.content else {}
        if not isinstance(body, dict):
            raise ValueError()
    except (httpx.HTTPError, ValueError, UnicodeError):
        raise HTTPException(503, "Cannot reach Supabase Auth. Please try again.") from None
    if response.is_success:
        return body
    code = body.get("error_code")
    if response.status_code == 429:
        raise HTTPException(429, "Too many attempts. Wait a minute before trying again.")
    if code == "email_not_confirmed":
        raise HTTPException(403, PENDING)
    if code in ("user_already_exists", "email_exists", "identity_already_exists"):
        raise HTTPException(409, "This address is already registered. Sign in or request a password reset.")
    if code == "weak_password":
        raise HTTPException(422, "Choose a stronger password.")
    if code in ("email_address_not_authorized", "over_email_send_rate_limit") or response.status_code >= 500:
        raise HTTPException(503, "Authentication service or email delivery unavailable. Please contact support.")
    if code == "user_banned":
        raise HTTPException(403, "This account is disabled.")
    if path.startswith("token?grant_type=password") and response.status_code == 400:
        raise HTTPException(401, INVALID)
    if path.startswith("token?grant_type=refresh_token") or token:
        raise HTTPException(401, "This session or link has expired. Please sign in again.")
    if admin and response.status_code == 404 and method == "GET" and code == "user_not_found":
        return {}
    raise HTTPException(503, "Unable to complete authentication. Please contact support.")


def signup(payload):
    return _request("POST", "signup", redirect=f"/login/{payload.role}", data={
        "email": payload.email.strip().lower(), "password": payload.password,
        "data": {
            "full_name": payload.full_name.strip(), "signup_role": payload.role,
            "timezone": payload.timezone, "management_preference": payload.management_preference,
        },
    })


def create_google_identity(email: str) -> str:
    # Only the Google callback, after Google's email_verified check, calls this.
    identity = _request("POST", "admin/users", admin=True, data={"email": email, "email_confirm": True})
    uid, verified_email = confirmed_identity(identity)
    if email.lower() != verified_email:
        raise HTTPException(403, "Account identity mismatch.")
    return uid


def pending_import(profile) -> bool:
    """Called only after a successful legacy password check. Leave the app profile untouched."""
    uid = str(UUID(profile.id))
    identity = _request("GET", f"admin/users/{uid}", admin=True)
    if not identity:
        identity = _request("POST", "admin/users", admin=True, data={
            "id": uid, "email": profile.email, "password_hash": profile.password_hash,
            "email_confirm": False,
        })
    if identity.get("id") != uid or identity.get("email", "").lower() != profile.email.lower():
        raise HTTPException(403, "Account identity mismatch. Please contact support.")
    if identity.get("email_confirmed_at"):
        return False
    resend(profile.email, profile.primary_role)
    return True


def resend(email: str, role: str):
    _request("POST", "resend", data={"email": email, "type": "signup"}, redirect=f"/login/{role}")


def password_login(email: str, password: str):
    return _request("POST", "token?grant_type=password", data={"email": email, "password": password})


def refresh(token: str):
    return _request("POST", "token?grant_type=refresh_token", data={"refresh_token": token})


def logout(token: str):
    _request("POST", "logout?scope=local", token=token)


def recover(email: str):
    _request("POST", "recover", data={"email": email}, redirect="/reset-password")


def set_password(token: str, password: str):
    _request("PUT", "user", token=token, data={"password": password})


def confirmed_identity(identity: dict) -> tuple[str, str]:
    if not identity.get("email_confirmed_at") or not identity.get("email") or identity.get("is_anonymous"):
        raise HTTPException(403, PENDING)
    try:
        return str(UUID(identity["id"])), identity["email"].lower()
    except (KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(401, "Invalid identity.") from None


def user_for_token(token: str) -> tuple[str, str]:
    return confirmed_identity(_request("GET", "user", token=token))


def is_provider_token(token: str) -> bool:
    # Select the verifier only. Neither verifier trusts these unverified claims.
    if not settings.supabase_auth_enabled:
        return False
    try:
        return "session_id" in jwt.get_unverified_claims(token)
    except (JWTError, ValueError, TypeError):
        return False


def verified_session(token: str) -> dict:
    # The project's Auth service validates signature, expiry and identity first.
    uid, email = user_for_token(token)
    try:
        claims = jwt.get_unverified_claims(token)
        if claims["sub"] != uid or claims.get("role") != "authenticated":
            raise ValueError()
        return {"sub": uid, "email": email, "sid": str(UUID(claims["session_id"]))}
    except (KeyError, ValueError, TypeError, AttributeError, JWTError):
        raise HTTPException(401, "Invalid session.") from None

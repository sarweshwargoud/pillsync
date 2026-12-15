import re
import secrets
from typing import Optional
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import HTTPException, status

from app.core.config import settings

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
_LOCAL_ORIGIN_RE = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$")


def ensure_google_oauth_configured() -> None:
    if not settings.google_oauth_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on the server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
        )


def resolve_redirect_uri(origin: Optional[str]) -> str:
    if origin:
        clean = origin.strip().rstrip("/")
        allowed = set(settings.cors_origin_list)
        if settings.GOOGLE_REDIRECT_URI:
            parsed = urlparse(settings.GOOGLE_REDIRECT_URI.strip())
            if parsed.scheme and parsed.netloc:
                allowed.add(f"{parsed.scheme}://{parsed.netloc}")
        if clean in allowed or (not settings.is_production and _LOCAL_ORIGIN_RE.match(clean)):
            return f"{clean}/auth/google/callback"
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Untrusted OAuth redirect origin.")

    if settings.GOOGLE_REDIRECT_URI and settings.GOOGLE_REDIRECT_URI.strip():
        return settings.GOOGLE_REDIRECT_URI.strip().rstrip("/")
    return f"{settings.FRONTEND_URL.strip().rstrip('/')}/auth/google/callback"


def sanitize_next_path(next_path: Optional[str]) -> Optional[str]:
    if not next_path:
        return None
    clean = next_path.strip()
    if clean.startswith("/") and not clean.startswith("//"):
        return clean
    return None


def build_google_authorize_url(*, redirect_uri: str, state: str) -> str:
    ensure_google_oauth_configured()
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID.strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "offline",
        "prompt": "select_account",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def new_oauth_nonce() -> str:
    return secrets.token_urlsafe(16)


def fetch_google_userinfo(*, code: str, redirect_uri: str) -> dict:
    ensure_google_oauth_configured()
    try:
        with httpx.Client(timeout=15.0) as client:
            token_res = client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.GOOGLE_CLIENT_ID.strip(),
                    "client_secret": settings.GOOGLE_CLIENT_SECRET.strip(),
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
                headers={"Accept": "application/json"},
            )
            if token_res.status_code != 200:
                err_data = {}
                try:
                    err_data = token_res.json()
                except Exception:
                    pass
                detail = err_data.get("error_description") or err_data.get("error") or "Google authorization code rejected."
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)

            access_token = token_res.json().get("access_token")
            if not access_token:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google did not return an access token.")

            info_res = client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            if info_res.status_code != 200:
                raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not read Google profile details.")
            profile_data = info_res.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach Google authentication servers. Please try again.",
        ) from exc

    email = str(profile_data.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google account did not provide an email address.")
    if profile_data.get("email_verified") is not True:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your Google email address must be verified before signing in.")

    return {
        "email": email,
        "name": str(profile_data.get("name") or email.split("@")[0]).strip()[:100],
        "picture": profile_data.get("picture"),
        "sub": str(profile_data.get("sub") or ""),
    }

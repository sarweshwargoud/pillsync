from urllib.parse import parse_qs, urlparse
from fastapi.testclient import TestClient

from app.core.config import settings
from app.models.notification import Notification
from app.routers import auth as auth_router


def test_google_oauth_unconfigured_and_origin_validation(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "")

    cfg = client.get("/api/auth/google/config")
    assert cfg.status_code == 200
    assert cfg.json() == {"enabled": False}

    url_res = client.get("/api/auth/google/url", params={"role": "patient", "origin": "http://localhost:5174"})
    assert url_res.status_code == 503

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-google-client-secret")

    cfg_on = client.get("/api/auth/google/config")
    assert cfg_on.json() == {"enabled": True}

    bad_origin = client.get(
        "/api/auth/google/url",
        params={"role": "patient", "origin": "https://evil-phishing.example.com"},
    )
    assert bad_origin.status_code == 400


def test_google_oauth_signup_login_and_rbac(client: TestClient, monkeypatch, db_session):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setattr(settings, "CORS_ORIGINS", "https://pillsync-ivory.vercel.app,http://localhost:5174")

    # 1. Start patient Google OAuth flow with management preference & invite next path
    url_res = client.get(
        "/api/auth/google/url",
        params={
            "role": "patient",
            "origin": "https://pillsync-ivory.vercel.app",
            "next": "/invite?token=abc123",
            "management_preference": "both",
        },
    )
    assert url_res.status_code == 200, url_res.text
    auth_url = url_res.json()["auth_url"]
    parsed = urlparse(auth_url)
    qs = parse_qs(parsed.query)
    assert parsed.netloc == "accounts.google.com"
    assert qs["redirect_uri"][0] == "https://pillsync-ivory.vercel.app/auth/google/callback"
    state_token = qs["state"][0]

    # Mock Google token/userinfo exchange
    monkeypatch.setattr(
        auth_router,
        "fetch_google_userinfo",
        lambda *, code, redirect_uri: {
            "email": "google.patient@example.com",
            "name": "Google Patient",
            "picture": "https://lh3.googleusercontent.com/avatar.png",
            "sub": "google-sub-1",
        },
    )

    # Tampered state fails cleanly with 401
    bad_ex = client.post(
        "/api/auth/google/exchange",
        json={"code": "mock-code-1", "state": "invalid.state.token"},
    )
    assert bad_ex.status_code == 401

    # Valid exchange creates new patient account with preserved preference & next_path
    ok_new = client.post(
        "/api/auth/google/exchange",
        json={"code": "mock-code-1", "state": state_token, "timezone": "Asia/Kolkata"},
    )
    assert ok_new.status_code == 200, ok_new.text
    body = ok_new.json()
    assert body["is_new_user"] is True
    assert body["role"] == "patient"
    assert body["next_path"] == "/invite?token=abc123"
    assert body["user"]["email"] == "google.patient@example.com"
    assert body["user"]["roles"] == ["patient"]
    assert body["user"]["preferences"]["management_preference"] == "both"
    assert body["access_token"]

    # 2. Existing user logging in again with Google returns is_new_user=False
    ok_existing = client.post(
        "/api/auth/google/exchange",
        json={"code": "mock-code-2", "state": state_token, "timezone": "Asia/Kolkata"},
    )
    assert ok_existing.status_code == 200
    assert ok_existing.json()["is_new_user"] is False
    welcome = db_session.query(Notification).filter_by(user_id=body["user"]["id"], notification_type="system").one()
    assert "first medicine" in welcome.message

    # 3. Role mismatch check: same patient email cannot sign into caregiver role
    cg_url = client.get(
        "/api/auth/google/url",
        params={"role": "caregiver", "origin": "http://localhost:5174"},
    )
    cg_state = parse_qs(urlparse(cg_url.json()["auth_url"]).query)["state"][0]
    mismatch = client.post(
        "/api/auth/google/exchange",
        json={"code": "mock-code-3", "state": cg_state},
    )
    assert mismatch.status_code == 403

    # 4. Security check: new users cannot self-assign admin via Google OAuth
    ad_url = client.get(
        "/api/auth/google/url",
        params={"role": "admin", "origin": "http://localhost:5174"},
    )
    ad_state = parse_qs(urlparse(ad_url.json()["auth_url"]).query)["state"][0]
    monkeypatch.setattr(
        auth_router,
        "fetch_google_userinfo",
        lambda *, code, redirect_uri: {
            "email": "random.stranger@example.com",
            "name": "Stranger",
            "picture": None,
            "sub": "google-sub-999",
        },
    )
    blocked_admin = client.post(
        "/api/auth/google/exchange",
        json={"code": "mock-code-4", "state": ad_state},
    )
    assert blocked_admin.status_code == 403

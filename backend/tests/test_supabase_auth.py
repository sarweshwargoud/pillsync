from uuid import uuid4
from unittest.mock import Mock

import httpx
import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.core.security import verify_password
from app.models.user import Profile
from app.models.notification import Notification, NotificationDelivery
from app.services import supabase_auth as provider


def enable(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://project.example.com")
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "public-test")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "server-test")


def session(uid, email, role, verified=True):
    return {
        "access_token": "test-access", "refresh_token": "test-refresh",
        "user": {
            "id": uid, "email": email, "email_confirmed_at": "2026-01-01" if verified else None,
            "user_metadata": {"signup_role": role, "full_name": "New Member"},
        },
    }


def test_verified_signup_and_roles(client, db_session, monkeypatch):
    enable(monkeypatch)
    assert client.get("/api/auth/config").json()["supabase_auth"] is True
    email = "verified-caregiver@example.com"
    payload = {"email": email, "password": "SamplePass123!", "full_name": "New Member", "role": "caregiver"}
    pending = Mock(return_value={"id": str(uuid4())})
    monkeypatch.setattr(provider, "signup", pending)
    result = client.post("/api/auth/register", json=payload)
    assert result.status_code == 201 and result.json() == {"verification_required": True}
    assert db_session.query(Profile).filter_by(email=email).first() is None
    uid = str(uuid4())
    authenticate = Mock(return_value=session(uid, email, "caregiver", verified=False))
    monkeypatch.setattr(provider, "password_login", authenticate)
    assert client.post("/api/auth/login", json=payload).status_code == 403
    authenticate.return_value = session(uid, email, "admin")
    assert client.post("/api/auth/login", json={**payload, "role": "admin"}).status_code == 403
    assert db_session.get(Profile, uid) is None
    assert db_session.query(Notification).filter_by(user_id=uid).count() == 0
    authenticate.return_value = session(uid, email, "caregiver")
    res = client.post("/api/auth/login", json=payload)
    assert res.status_code == 200
    assert res.json()["user"]["roles"] == ["caregiver"]
    assert res.json()["user"]["id"] == uid
    assert db_session.get(Profile, uid).password_hash == provider.PROVIDER_PASSWORD
    assert client.post("/api/auth/login", json={**payload, "role": "admin"}).status_code == 403
    assert client.post("/api/auth/token", data={"username": email, "password": payload["password"]}).status_code == 200
    welcome = db_session.query(Notification).filter_by(user_id=uid, notification_type="system").one()
    assert welcome.dedupe_key == f"welcome:{uid}"
    assert "invitation" in welcome.message and not welcome.is_read
    delivery = db_session.query(NotificationDelivery).filter_by(notification_id=welcome.id).one()
    assert delivery.channel == "in_app" and delivery.status == "delivered"


def test_legacy_import_waits_for_password_and_verification(client, monkeypatch, db_session):
    email = "existing-person@example.com"
    data = {"full_name": "Existing", "email": email, "role": "patient", "password": "ExistingPass123!"}
    uid = client.post("/api/auth/register", json=data).json()["user"]["id"]
    legacy = db_session.get(Profile, uid)
    original = legacy.password_hash
    enable(monkeypatch)
    request = Mock(side_effect=[{}, {"id": uid, "email": email}, {}])
    monkeypatch.setattr(provider, "_request", request)
    assert client.post("/api/auth/login", json={**data, "password": "wrong"}).status_code == 401
    request.assert_not_called()
    assert client.post("/api/auth/login", json=data).status_code == 403
    assert request.call_args_list[1].kwargs["data"] == {
        "id": uid, "email": email, "password_hash": original, "email_confirm": False,
    }
    assert request.call_args_list[2].args[1] == "resend"
    db_session.refresh(legacy)
    assert legacy.password_hash == original
    confirmed = {"id": uid, "email": email, "email_confirmed_at": "2026-01-01"}
    request.side_effect = [confirmed, session(str(uuid4()), email, "patient")]
    assert client.post("/api/auth/login", json=data).status_code == 403
    db_session.refresh(legacy)
    assert legacy.password_hash == original
    request.side_effect = [confirmed, session(uid, email, "admin")]
    result = client.post("/api/auth/login", json=data)
    assert result.status_code == 200 and result.json()["user"]["roles"] == ["patient"]
    db_session.refresh(legacy)
    assert not verify_password(data["password"], legacy.password_hash)
    request.side_effect = HTTPException(401, "Rejected")
    assert client.post("/api/auth/login", json=data).status_code == 401


def test_production_never_falls_back_on_missing_configuration(client, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert client.get("/api/auth/config").json()["supabase_auth"] is False
    res = client.post("/api/auth/login", json={"email": "new@example.com", "password": "Password123"})
    assert res.status_code == 503


def test_auth_rest_errors_and_credential_boundaries(client, monkeypatch):
    enable(monkeypatch)
    req = Mock(return_value=httpx.Response(400, json={"error_code": "invalid_credentials", "msg": "private"}))
    monkeypatch.setattr(provider.httpx, "request", req)
    res = client.post("/api/auth/login", json={"email": "missing@example.com", "password": "Example123!"})
    assert res.status_code == 401 and "private" not in res.text
    assert req.call_args.kwargs["headers"] == {"apikey": "public-test"}
    req.return_value = httpx.Response(200, json={})
    assert client.post("/api/auth/forgot-password", json={"email": "someone@example.com"}).status_code == 200
    assert "reset-password" in req.call_args.args[1]
    assert client.post("/api/auth/resend", json={"email": "someone@example.com", "role": "patient"}).status_code == 200
    req.return_value = httpx.Response(401, json={"error_code": "bad_jwt"})
    assert client.post("/api/auth/reset-password", json={"token": "bad", "new_password": "Example123!"}).status_code == 401
    assert req.call_args.kwargs["headers"]["Authorization"] == "Bearer bad"
    assert req.call_args.args[0] == "GET"

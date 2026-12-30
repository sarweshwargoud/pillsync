from unittest.mock import Mock

import pytest
from sqlalchemy.exc import SQLAlchemyError

from app import main
from app.core.config import Settings, settings
from app.routers import auth
from app.services import gemini_service, storage_service
from app.services.language_service import translate_text_bhashini


def test_postgres_disables_public_demo_setup(client, monkeypatch):
    url = "postgresql://localhost/pillsync"
    config = Settings(_env_file=None, DATABASE_URL=url, AUTO_SEED_DEMO=True)
    assert not config.AUTO_SEED_DEMO
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    assert client.get("/api/auth/config").json()["demo"] is False
    assert client.post("/api/auth/demo", json={}).status_code == 403
    login = client.post("/api/auth/login", json={
        "email": "admin@pillsync.demo", "password": "Admin@123", "role": "admin",
    })
    assert login.status_code == 403


def test_production_requires_private_signing_key():
    with pytest.raises(ValueError, match="private signing key"):
        Settings(_env_file=None, ENVIRONMENT="production", SECRET_KEY="change-me")


def test_health_checks_connectivity(client, monkeypatch):
    monkeypatch.setattr(main.engine, "connect", Mock(side_effect=SQLAlchemyError("private details")))
    res = client.get("/api/health")
    assert res.status_code == 503
    assert res.json()["database"] == "unreachable"
    assert "private details" not in res.text


def test_reset_token_never_returned(client, monkeypatch):
    email = "reset-check@example.com"
    res = client.post("/api/auth/register", json={
        "email": email, "password": "SampleReset123", "full_name": "Test User", "role": "patient",
    })
    assert res.status_code == 201
    endpoint = "/api/auth/forgot-password"
    assert client.post(endpoint, json={"email": email}).status_code == 503
    monkeypatch.setattr(settings, "SENDGRID_API_KEY", "test-only")
    monkeypatch.setattr(settings, "SENDGRID_FROM_EMAIL", "sender@example.com")
    send = Mock(return_value=("delivered", None))
    monkeypatch.setattr(auth, "_send_email", send)
    res = client.post(endpoint, json={"email": email})
    assert res.status_code == 200
    assert res.json() == client.post(endpoint, json={"email": "absent@example.com"}).json()
    assert "reset_token" not in res.json()
    send.assert_called_once()
    assert "reset-password?token=" in send.call_args.args[2]


def test_gemini_translation_and_errors(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(gemini_service, "generate_text", Mock(return_value=("வணக்கம்", None)))
    result = translate_text_bhashini("Hello", "en", "ta")
    assert result["provider"] == "gemini"
    assert "private" not in gemini_service._format_error(Exception("private"))


def test_failed_sync_is_not_acknowledged_as_synced(client):
    login = client.post("/api/auth/login", json={
        "email": "patient@pillsync.demo", "password": "Patient@123", "role": "patient",
    })
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    event = {
        "client_event_id": "invalid_offline_example",
        "event_type": "dose_taken",
        "event_payload": {"medication_id": "missing"},
    }
    for _ in range(2):
        result = client.post("/api/sync/push", headers=headers, json={"events": [event]}).json()
        assert len(result["errors"]) == 1
        assert not result["skipped_duplicates"]


def test_private_storage_only(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://example.com")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "test-only")
    response = Mock(status_code=200)
    response.json.return_value = {"public": True}
    monkeypatch.setattr(storage_service.httpx.Client, "get", Mock(return_value=response))
    with pytest.raises(RuntimeError, match="private upload bucket"):
        storage_service.ensure_storage_bucket()
    assert storage_service.read_upload("test/../other/file.txt") is None

from uuid import uuid4
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.core.config import settings
from app.models.user import CaregiverAssignment
from app.routers import auth
from app.services import chat_history, language_service


def login(client, role):
    res = client.post("/api/auth/login", json={
        "role": role, "email": f"{role}@pillsync.demo", "password": f"{role.capitalize()}@123",
    })
    assert res.status_code == 200
    return {"Authorization": "Bearer " + res.json()["access_token"]}, res.json()


@pytest.mark.parametrize("role", ["patient", "caregiver", "admin"])
def test_role_sign_in(client, role, monkeypatch):
    headers, user = login(client, role)
    assert client.get("/api/auth/me", headers=headers).json()["roles"] == [role]
    refresh = client.post("/api/auth/refresh", json={"refresh_token": user["refresh_token"]})
    assert refresh.json()["user"]["roles"] == [role]
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": refresh.json()["refresh_token"]}).status_code == 401
    email = user["user"]["email"]
    assert client.post("/api/auth/login", json={"email": email, "password": "wrong"}).status_code == 401
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(auth, "fetch_google_userinfo", lambda **kw: {"email": email})
    url = client.get("/api/auth/google/url", params={"role": role}).json()["auth_url"]
    state = parse_qs(urlparse(url).query)["state"][0]
    google = client.post("/api/auth/google/exchange", json={"code": "test-code", "state": state})
    assert google.status_code == 200
    assert google.json()["user"]["id"] == user["user"]["id"]
    assert google.json()["role"] == role
    user = google.json()
    headers = {"Authorization": "Bearer " + user["access_token"]}
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert client.post("/api/auth/refresh", json={"refresh_token": user["refresh_token"]}).status_code == 403
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_chat_lifecycle(client, monkeypatch):
    patient, _ = login(client, "patient")
    caregiver, _ = login(client, "caregiver")
    admin, _ = login(client, "admin")
    path = "/api/assistant/chats/patient"
    chat_id = str(uuid4())
    for question in ("What medicines today?", "When is my next dose?"):
        resp = client.post("/api/voice/interact", headers=patient, json={"transcript": question, "chat_id": chat_id})
        assert resp.json()["chat_saved"] is True
    chats = client.get(path, headers=patient)
    assert chats.headers["cache-control"] == "no-store"
    assert len(chats.json()[0]["turns"]) == 2
    assert chats.json()[0]["turns"][1]["reply"] == resp.json()["reply"]
    assert "audio_base64" not in chats.text and "action_result" not in chats.text
    for outsider in (caregiver, admin):
        assert client.get(path, headers=outsider).status_code == 403
        assert client.delete(f"{path}/{chat_id}", headers=outsider).status_code == 403
    assert client.patch(f"{path}/{chat_id}", headers=patient, json={"title": "Tomorrow"}).status_code == 200
    assert client.get(path, headers=patient).json()[0]["title"] == "Tomorrow"
    assert client.delete(f"{path}/{chat_id}", headers=patient).status_code == 200
    assert client.get(path, headers=patient).json() == []
    def unavailable(*args, **kwargs):
        raise OSError()
    monkeypatch.setattr(chat_history, "read_upload", unavailable)
    assert client.get(path, headers=patient).status_code == 503
    result = client.post("/api/voice/interact", headers=patient, json={"transcript": question, "chat_id": chat_id})
    assert result.status_code == 200 and result.json()["chat_saved"] is False


def test_caregiver_history_scope(client, db_session):
    headers, auth_data = login(client, "caregiver")
    url = "/api/assistant/chats/caregiver"
    res = client.post("/api/caregivers/assistant", headers=headers,
                      json={"question": "Summary", "chat_id": str(uuid4())})
    assert res.json()["chat_saved"] is True
    assert len(client.get(url, headers=headers).json()) == 1
    assignment = db_session.query(CaregiverAssignment).filter_by(caregiver_id=auth_data["user"]["id"]).first()
    assignment.status = "removed"
    db_session.commit()
    assert client.get(url, headers=headers).json() == []


def test_voice_playback_and_fallback(client, monkeypatch):
    headers, _ = login(client, "patient")
    url = "/api/voice/tts"
    payload = {"text": "Hello there.", "language": "en", "elevenlabs": True}
    assert client.post(url, json=payload).status_code == 401
    assert client.post(url, headers=headers, json=payload).json()["provider"] == "browser_fallback"
    monkeypatch.setattr(settings, "ELEVENLABS_API_KEY", "test-only")
    calls = []
    def speech(endpoint, **kwargs):
        calls.append(kwargs)
        return httpx.Response(200, headers={"content-type": "audio/mpeg"}, content=b"ID3",
                              request=httpx.Request("POST", endpoint))
    monkeypatch.setattr(language_service.httpx, "post", speech)
    client.post(url, headers=headers, json={"text": "Test"})
    assert not calls
    data = client.post(url, headers=headers, json=payload).json()
    assert data["provider"] == "elevenlabs" and data["audio_base64"] == "SUQz"
    assert calls[0]["json"]["text"] == payload["text"]
    assert calls[0]["headers"]["xi-api-key"] == "test-only"
    def timeout(*args, **kwargs):
        raise httpx.ReadTimeout("Timed out")
    monkeypatch.setattr(language_service.httpx, "post", timeout)
    assert client.post(url, headers=headers, json=payload).json()["provider"] == "browser_fallback"

from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.models.user import CaregiverInvitation


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register(client: TestClient, *, name: str, email: str, role: str, phone: str | None = None):
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "email": email,
            "password": "Password123",
            "role": role,
            "phone": phone,
            "timezone": "UTC",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    return data["access_token"], data["user"]["id"]


def test_patient_invites_caregiver_and_caregiver_accepts(client: TestClient):
    pt_tok, pt_id = _register(client, name="Rama Devi", email="rama.p2c@example.com", role="patient")
    cg_tok, cg_id = _register(client, name="Sita Rao", email="sita.cg@example.com", role="caregiver")

    # Patient sends invitation with granular permissions
    inv_res = client.post(
        "/api/invitations",
        headers=_h(pt_tok),
        json={
            "direction": "patient_to_caregiver",
            "invitee_name": "Sita Rao",
            "invitee_email": "sita.cg@example.com",
            "relationship": "Daughter",
            "requested_permissions": [
                "view_profile",
                "view_medications",
                "add_medications",
                "upload_prescriptions",
                "scan_medicines",
                "create_schedules",
                "log_doses",
                "view_history",
                "view_analytics",
                "manage_refills",
                "receive_notifications",
            ],
            "message": "Please help manage my daily tablets.",
        },
    )
    assert inv_res.status_code == 201, inv_res.text
    tok = inv_res.json()["invite_token"]
    inv_id = inv_res.json()["invitation"]["id"]

    # Before acceptance, caregiver CANNOT access patient records
    assert client.get(f"/api/caregivers/patients/{pt_id}", headers=_h(cg_tok)).status_code == 403

    # Wrong user cannot accept
    other_cg_tok, _ = _register(client, name="Stranger CG", email="stranger.cg@example.com", role="caregiver")
    assert client.post("/api/invitations/accept", headers=_h(other_cg_tok), json={"token": tok}).status_code == 403

    # Target caregiver previews and accepts
    prev = client.get("/api/invitations/preview", params={"token": tok})
    assert prev.status_code == 200
    assert prev.json()["direction"] == "patient_to_caregiver"
    assert prev.json()["relationship"] == "Daughter"

    acc = client.post(f"/api/invitations/{inv_id}/accept", headers=_h(cg_tok))
    assert acc.status_code == 200, acc.text
    assert acc.json()["assignment"]["status"] == "active"

    # Reusing same token fails cleanly with 409
    assert client.post("/api/invitations/accept", headers=_h(cg_tok), json={"token": tok}).status_code == 409

    # Caregiver can now add medication for Rama Devi and NEVER mixes it into caregiver profile
    add_med = client.post(
        "/api/medications",
        headers=_h(cg_tok),
        json={
            "patient_id": pt_id,
            "name": "Metformin",
            "category": "Diabetes",
            "dosage": "500 mg",
            "dose_quantity": 1,
            "unit": "tablet",
            "quantity_available": 20,
            "frequency": "once_daily",
            "start_date": "2026-12-01",
            "food_instructions": "after_food",
            "times": ["08:00"],
            "days_of_week": [0, 1, 2, 3, 4, 5, 6],
            "timezone": "UTC",
        },
    )
    assert add_med.status_code == 201, add_med.text
    med_id = add_med.json()["id"]
    assert add_med.json()["patient_id"] == pt_id
    assert add_med.json()["created_by"] == cg_id

    # Patient retains independent access to add/manage medicines while caregiver is assigned
    pt_med = client.post(
        "/api/medications",
        headers=_h(pt_tok),
        json={
            "name": "Vitamin D3",
            "category": "Vitamins",
            "dosage": "1000 IU",
            "dose_quantity": 1,
            "unit": "capsule",
            "quantity_available": 30,
            "frequency": "once_daily",
            "start_date": "2026-12-01",
            "times": ["09:00"],
            "days_of_week": [0, 1, 2, 3, 4, 5, 6],
            "timezone": "UTC",
        },
    )
    assert pt_med.status_code == 201, pt_med.text

    # Duplicate active medicine by another user returns 409 conflict
    dup_med = client.post(
        "/api/medications",
        headers=_h(cg_tok),
        json={
            "patient_id": pt_id,
            "name": "Vitamin D3",
            "dosage": "1000 IU",
            "dose_quantity": 1,
            "unit": "capsule",
            "quantity_available": 10,
            "frequency": "once_daily",
            "start_date": "2026-12-01",
            "times": ["09:00"],
        },
    )
    assert dup_med.status_code == 409

    # Caregiver CANNOT change doctor's prescribed dosage independently
    bad_edit = client.put(
        f"/api/medications/{med_id}",
        headers=_h(cg_tok),
        json={"dosage": "1000 mg"},
    )
    assert bad_edit.status_code == 403

    # Caregiver CAN upload prescription on behalf of assigned patient (stored under patient)
    rx_up = client.post(
        "/api/prescriptions/upload",
        headers=_h(cg_tok),
        files={"file": ("rx.jpg", b"\xff\xd8\xff\xe0TEST", "image/jpeg")},
        data={"verification_status": "pending", "patient_id": pt_id},
    )
    assert rx_up.status_code == 201, rx_up.text
    assert rx_up.json()["patient_id"] == pt_id
    assert rx_up.json()["uploaded_by"] == cg_id

    # Caregiver CANNOT upload prescription for an unassigned patient
    _, other_pt_id = _register(client, name="Other Patient", email="other.pt@example.com", role="patient")
    bad_rx = client.post(
        "/api/prescriptions/upload",
        headers=_h(cg_tok),
        files={"file": ("rx.jpg", b"\xff\xd8\xff\xe0TEST", "image/jpeg")},
        data={"verification_status": "pending", "patient_id": other_pt_id},
    )
    assert bad_rx.status_code == 403


def test_invitation_reject_expire_cancel_revoke_and_multi_relations(client: TestClient, db_session):
    pt_tok, pt_id = _register(client, name="Lakshmi", email="lakshmi@example.com", role="patient")
    cg1_tok, cg1_id = _register(client, name="Caregiver One", email="cg1.multi@example.com", role="caregiver")
    cg2_tok, cg2_id = _register(client, name="Caregiver Two", email="cg2.multi@example.com", role="caregiver")

    # Reject flow
    rej_inv = client.post(
        "/api/invitations",
        headers=_h(cg1_tok),
        json={"direction": "caregiver_to_patient", "invitee_email": "lakshmi@example.com", "relationship": "Son"},
    )
    assert rej_inv.status_code == 201
    rej_id = rej_inv.json()["invitation"]["id"]
    assert client.post(f"/api/invitations/{rej_id}/reject", headers=_h(pt_tok)).status_code == 200
    assert client.get(f"/api/caregivers/patients/{pt_id}", headers=_h(cg1_tok)).status_code == 403

    # Cancel before acceptance
    cancel_inv = client.post(
        "/api/invitations",
        headers=_h(pt_tok),
        json={"direction": "patient_to_caregiver", "invitee_email": "cg1.multi@example.com", "relationship": "Son"},
    )
    assert cancel_inv.status_code == 201
    cancel_id = cancel_inv.json()["invitation"]["id"]
    cancel_tok = cancel_inv.json()["invite_token"]
    assert client.post(f"/api/invitations/{cancel_id}/cancel", headers=_h(pt_tok)).status_code == 200
    assert client.post("/api/invitations/accept", headers=_h(cg1_tok), json={"token": cancel_tok}).status_code == 400

    # Expired invitation
    exp_inv = client.post(
        "/api/invitations",
        headers=_h(pt_tok),
        json={"direction": "patient_to_caregiver", "invitee_email": "cg1.multi@example.com", "relationship": "Son"},
    )
    assert exp_inv.status_code == 201
    exp_id = exp_inv.json()["invitation"]["id"]
    exp_tok = exp_inv.json()["invite_token"]
    row = db_session.get(CaregiverInvitation, exp_id)
    row.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.commit()
    assert client.post("/api/invitations/accept", headers=_h(cg1_tok), json={"token": exp_tok}).status_code == 400

    # Multi-caregiver assignment & live revocation while logged in
    resend = client.post(f"/api/invitations/{exp_id}/resend", headers=_h(pt_tok))
    assert resend.status_code == 200
    acc1 = client.post("/api/invitations/accept", headers=_h(cg1_tok), json={"token": resend.json()["invite_token"]})
    assert acc1.status_code == 200
    assign1_id = acc1.json()["assignment"]["id"]

    inv2 = client.post(
        "/api/invitations",
        headers=_h(pt_tok),
        json={"direction": "patient_to_caregiver", "invitee_email": "cg2.multi@example.com", "relationship": "Spouse"},
    )
    assert inv2.status_code == 201
    assert client.post("/api/invitations/accept", headers=_h(cg2_tok), json={"token": inv2.json()["invite_token"]}).status_code == 200

    my_cgs = client.get("/api/patients/caregivers", headers=_h(pt_tok))
    assert len(my_cgs.json()) == 2

    # Patient switches management preference freely
    pref = client.put(
        "/api/patients/preferences",
        headers=_h(pt_tok),
        json={"management_preference": "both"},
    )
    assert pref.status_code == 200
    assert pref.json()["management_preference"] == "both"

    # Patient updates permissions on cg1 then revokes cg1 immediately
    upd = client.patch(
        f"/api/patients/caregivers/{assign1_id}/permissions",
        headers=_h(pt_tok),
        json={"permissions": ["view_profile", "view_medications", "log_doses"]},
    )
    assert upd.status_code == 200
    assert "add_medications" not in upd.json()["permissions"]

    revoke = client.put(
        f"/api/patients/caregivers/{assign1_id}",
        headers=_h(pt_tok),
        json={"status": "removed"},
    )
    assert revoke.status_code == 200
    # Revoked caregiver immediately loses access even with valid JWT
    assert client.get(f"/api/caregivers/patients/{pt_id}", headers=_h(cg1_tok)).status_code == 403
    # Second caregiver remains active
    assert client.get(f"/api/caregivers/patients/{pt_id}", headers=_h(cg2_tok)).status_code == 200

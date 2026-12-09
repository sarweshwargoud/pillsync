from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_demo_flow(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    demo_res = client.post("/api/auth/demo", json={"timezone": "Asia/Kolkata"})
    assert demo_res.status_code == 200
    assert demo_res.json()["ok"] is True

    # Role mismatch check
    bad_role = client.post(
        "/api/auth/login",
        json={"email": "patient@pillsync.demo", "password": "Patient@123", "role": "admin"},
    )
    assert bad_role.status_code == 403

    # Valid login
    pt_login = client.post(
        "/api/auth/login",
        json={"email": "patient@pillsync.demo", "password": "Patient@123", "role": "patient"},
    )
    assert pt_login.status_code == 200
    pt_token = pt_login.json()["access_token"]
    pt_refresh = pt_login.json()["refresh_token"]

    # Refresh token
    ref_res = client.post("/api/auth/refresh", json={"refresh_token": pt_refresh})
    assert ref_res.status_code == 200
    assert "access_token" in ref_res.json()

    # Patient dashboard & meds
    dash = client.get("/api/patients/dashboard", headers=_auth_header(pt_token))
    assert dash.status_code == 200
    assert len(dash.json()["medications"]) == 5

    # Patient creates a new medicine, logs a dose, updates stock
    med_res = client.post(
        "/api/medications",
        headers=_auth_header(pt_token),
        json={
            "name": "Zinc Gluconate",
            "category": "Vitamins",
            "dosage": "50 mg",
            "dose_quantity": 1,
            "unit": "tablet",
            "quantity_available": 30,
            "frequency": "once_daily",
            "start_date": "2026-12-01",
            "food_instructions": "after_food",
            "times": ["09:00"],
            "days_of_week": [0, 1, 2, 3, 4, 5, 6],
            "timezone": "Asia/Kolkata",
        },
    )
    assert med_res.status_code == 201
    med_id = med_res.json()["id"]

    # Record dose taken -> stock decreases from 30 to 29
    sched_for = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    dose_res = client.post(
        "/api/doses/new/taken",
        headers=_auth_header(pt_token),
        json={"medication_id": med_id, "scheduled_for": sched_for},
    )
    assert dose_res.status_code == 200
    assert dose_res.json()["status"] == "taken"

    med_after = client.get(f"/api/medications/{med_id}", headers=_auth_header(pt_token))
    assert med_after.json()["quantity_available"] == 29.0

    # Refill predictions & stock adjustment
    stock_res = client.post(
        "/api/refills/update-stock",
        headers=_auth_header(pt_token),
        json={"medication_id": med_id, "mode": "refill", "amount": 11, "note": "Top up"},
    )
    assert stock_res.status_code == 200
    med_after_refill = client.get(f"/api/medications/{med_id}", headers=_auth_header(pt_token))
    assert med_after_refill.json()["quantity_available"] == 40.0


def test_register_and_rbac(client: TestClient):
    # Register a new patient
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Test Patient",
            "email": "test.patient@example.com",
            "password": "Password123",
            "role": "patient",
            "timezone": "UTC",
        },
    )
    assert reg.status_code == 201
    new_token = reg.json()["access_token"]
    me_res = client.get("/api/auth/me", headers=_auth_header(new_token))
    assert me_res.status_code == 200
    assert me_res.json()["roles"] == ["patient"]

    # Caregiver login
    cg_login = client.post(
        "/api/auth/login",
        json={"email": "caregiver@pillsync.demo", "password": "Caregiver@123", "role": "caregiver"},
    )
    assert cg_login.status_code == 200
    cg_token = cg_login.json()["access_token"]

    # Caregiver cannot access admin dashboard
    forbidden_admin = client.get("/api/admin/dashboard", headers=_auth_header(cg_token))
    assert forbidden_admin.status_code == 403

    # Caregiver can read assigned patients
    cg_pts = client.get("/api/caregivers/patients", headers=_auth_header(cg_token))
    assert cg_pts.status_code == 200
    assignments = cg_pts.json()["assignments"]
    assert len(assignments) == 3

    # Caregiver cannot read unassigned patient
    new_patient_id = me_res.json()["id"]
    unassigned = client.get(f"/api/caregivers/patients/{new_patient_id}", headers=_auth_header(cg_token))
    assert unassigned.status_code == 403

    # Caregiver cannot update stock for Maria (can_manage_stock=False)
    maria_med = next(
        m
        for m in cg_pts.json()["medications"]
        if any(a["patient_id"] == m["patient_id"] and not a["can_manage_stock"] for a in assignments)
    )
    denied_stock = client.post(
        "/api/refills/update-stock",
        headers=_auth_header(cg_token),
        json={"medication_id": maria_med["id"], "mode": "refill", "amount": 10},
    )
    assert denied_stock.status_code == 403

    # Admin login & stats
    ad_login = client.post(
        "/api/auth/login",
        json={"email": "admin@pillsync.demo", "password": "Admin@123", "role": "admin"},
    )
    assert ad_login.status_code == 200
    ad_token = ad_login.json()["access_token"]

    stats = client.get("/api/admin/dashboard", headers=_auth_header(ad_token))
    assert stats.status_code == 200
    assert stats.json()["total_users"] >= 8

    audit = client.get("/api/admin/audit-logs", headers=_auth_header(ad_token))
    assert audit.status_code == 200
    assert len(audit.json()) > 0


def test_caregiver_assign_and_invite_patient_flow(client: TestClient):
    cg_login = client.post(
        "/api/auth/login",
        json={"email": "caregiver@pillsync.demo", "password": "Caregiver@123", "role": "caregiver"},
    )
    assert cg_login.status_code == 200
    cg_token = cg_login.json()["access_token"]

    # Direct assign-by-email without invitation acceptance must be blocked for patient privacy
    assign_res = client.post(
        "/api/caregivers/patients/assign-by-email",
        headers=_auth_header(cg_token),
        json={"patient_email": "test.patient@example.com", "relationship": "Family member", "can_manage_stock": True},
    )
    assert assign_res.status_code == 403, assign_res.text

    # Invite an already-registered patient by email (must stay pending until patient accepts)
    invite_existing = client.post(
        "/api/caregivers/patients/invite",
        headers=_auth_header(cg_token),
        json={"patient_email": "test.patient@example.com", "relationship": "Family member", "can_manage_stock": True},
    )
    assert invite_existing.status_code == 200, invite_existing.text
    assert invite_existing.json()["existing_account"] is True
    assert invite_existing.json()["invitation"]["invitation_status"] == "pending"
    existing_tok = invite_existing.json()["invite_token"]

    # Before acceptance, caregiver cannot access test.patient@example.com
    before_pts = client.get("/api/caregivers/patients", headers=_auth_header(cg_token))
    assert "test.patient@example.com" not in {a["patient"]["email"] for a in before_pts.json()["assignments"]}

    # Patient logs in and explicitly accepts invitation
    tp_login = client.post(
        "/api/auth/login",
        json={"email": "test.patient@example.com", "password": "Password123", "role": "patient"},
    )
    assert tp_login.status_code == 200
    tp_acc = client.post(
        "/api/caregivers/accept-invite",
        headers=_auth_header(tp_login.json()["access_token"]),
        json={"token": existing_tok},
    )
    assert tp_acc.status_code == 200, tp_acc.text

    # Send invite link to a new patient email
    invite_res = client.post(
        "/api/caregivers/patients/invite",
        headers=_auth_header(cg_token),
        json={"patient_email": "invited.elder@example.com", "relationship": "Parent", "can_manage_stock": True},
    )
    assert invite_res.status_code == 200, invite_res.text
    invite_token = invite_res.json()["invite_token"]
    assert "/invite?token=" in invite_res.json()["invite_url"]

    # Public invite preview
    prev_res = client.get("/api/caregivers/invite-preview", params={"token": invite_token})
    assert prev_res.status_code == 200
    assert prev_res.json()["patient_email"] == "invited.elder@example.com"
    assert prev_res.json()["relationship"] == "Parent"
    assert prev_res.json()["existing_patient"] is False

    # Patient signs up (still NOT connected until explicit acceptance)
    reg_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Invited Elder",
            "email": "invited.elder@example.com",
            "password": "Password123!",
            "role": "patient",
            "timezone": "UTC",
        },
    )
    assert reg_res.status_code == 201
    pt_token = reg_res.json()["access_token"]

    before_accept_pts = client.get("/api/caregivers/patients", headers=_auth_header(cg_token))
    assert "invited.elder@example.com" not in {a["patient"]["email"] for a in before_accept_pts.json()["assignments"]}

    acc_res = client.post(
        "/api/caregivers/accept-invite",
        headers=_auth_header(pt_token),
        json={"token": invite_token},
    )
    assert acc_res.status_code == 200, acc_res.text
    assert acc_res.json()["ok"] is True

    # Caregiver now sees both invited & accepted patients
    cg_pts = client.get("/api/caregivers/patients", headers=_auth_header(cg_token))
    assert cg_pts.status_code == 200
    emails = {a["patient"]["email"] for a in cg_pts.json()["assignments"]}
    assert "test.patient@example.com" in emails
    assert "invited.elder@example.com" in emails

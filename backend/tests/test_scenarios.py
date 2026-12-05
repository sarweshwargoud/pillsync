from datetime import date, datetime, timedelta, timezone

from app.core.security import hash_password
from app.models.enhancements import (
    InventoryTransaction,
    MedicationScheduleVersion,
    PatientPreference,
    PrescriptionVerification,
)
from app.models.medication import DoseLog, Medication, MedicationSchedule, Prescription
from app.models.notification import Notification, SystemSettings
from app.models.user import CaregiverAssignment, Profile, UserRole
from app.services.ocr_service import parse_prescription_text_spacy
from app.services.reminder_service import process_medication_reminders


def _auth_header(client, email: str, password: str, role: str):
    r = client.post("/api/auth/login", json={"email": email, "password": password, "role": role})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, r.json()["user"]


def _create_patient_with_due_med(client, email="elder@example.com", med_name="Metformin"):
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Lakshmi Rao",
            "email": email,
            "password": "Password123!",
            "role": "patient",
            "timezone": "UTC",
        },
    )
    assert reg.status_code == 201, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    user_id = reg.json()["user"]["id"]

    now = datetime.now(timezone.utc)
    due_hhmm = (now - timedelta(minutes=10)).strftime("%H:%M")
    today_str = now.date().isoformat()
    med_res = client.post(
        "/api/medications",
        headers=headers,
        json={
            "name": med_name,
            "category": "Diabetes",
            "dosage": "500 mg",
            "dose_quantity": 1,
            "unit": "tablet",
            "quantity_available": 20,
            "frequency": "once_daily",
            "start_date": today_str,
            "food_instructions": "after_food",
            "times": [due_hhmm],
            "days_of_week": [0, 1, 2, 3, 4, 5, 6],
            "timezone": "UTC",
        },
    )
    assert med_res.status_code == 201, med_res.text
    return headers, user_id, med_res.json(), now


def test_scenario_1_telugu_elderly_schedule_and_scenario_7_language_switch(client):
    headers, user_id, _med, _now = _create_patient_with_due_med(client, email="telugu_senior@example.com")

    # Phase 1: Enable Senior Mode and Telugu language
    pref_res = client.put(
        "/api/patients/preferences",
        headers=headers,
        json={
            "preferred_language": "te",
            "senior_mode_enabled": True,
            "font_size": "extra_large",
            "contrast_preference": "high",
            "onboarding_completed": True,
        },
    )
    assert pref_res.status_code == 200
    assert pref_res.json()["preferred_language"] == "te"
    assert pref_res.json()["senior_mode_enabled"] is True

    # Scenario 1: Telugu voice question returns real DB medication record in Telugu
    v1 = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "నాకు ఈరోజు ఏ మందులు వేసుకోవాలి?", "language": "te"},
    )
    assert v1.status_code == 200, v1.text
    body1 = v1.json()
    assert "Metformin" in body1["reply"]
    assert body1["recognized_intent"] == "today_schedule"

    # Scenario 7: Switch language to Hindi via voice and verify persistence
    v2 = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "Change the application language to Hindi", "language": "te"},
    )
    assert v2.status_code == 200
    assert v2.json()["updated_language"] == "hi"

    pref_after = client.get("/api/patients/preferences", headers=headers)
    assert pref_after.json()["preferred_language"] == "hi"


def test_scenario_2_and_3_voice_confirmation_and_duplicate_dose_prevention(client, db_session):
    headers, _uid, med, now = _create_patient_with_due_med(client, email="voice_confirm@example.com")

    # Scenario 2: Confirm via voice
    v_take = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "I have taken it", "language": "en", "confirm_action": True},
    )
    assert v_take.status_code == 200, v_take.text
    assert v_take.json()["recognized_intent"] == "confirm_taken"
    assert v_take.json()["action_result"]["already_recorded"] is False

    med_after = client.get(f"/api/medications/{med['id']}", headers=headers).json()
    assert med_after["quantity_available"] == 19.0

    # Scenario 3a: Repeating voice confirmation must NOT create duplicate log or double deduct stock
    v_dup = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "I have taken it", "language": "en", "confirm_action": True},
    )
    assert v_dup.status_code == 200
    assert v_dup.json()["action_result"]["already_recorded"] is True
    assert "already recorded" in v_dup.json()["reply"].lower()

    med_after_dup = client.get(f"/api/medications/{med['id']}", headers=headers).json()
    assert med_after_dup["quantity_available"] == 19.0

    # Scenario 3b: API prevent_duplicate=True returns HTTP 409 Conflict
    logs = client.get("/api/adherence/history", headers=headers).json()
    assert len(logs) == 1
    sched_iso = logs[0]["scheduled_for"]
    dup_api = client.post(
        "/api/doses/new/taken",
        headers=headers,
        json={
            "medication_id": med["id"],
            "scheduled_for": sched_iso,
            "prevent_duplicate": True,
        },
    )
    assert dup_api.status_code == 409

    # Safety rule: doubling missed dose request is refused
    safety = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "Can I take double dose because I forgot?", "language": "en"},
    )
    assert safety.status_code == 200
    assert safety.json()["recognized_intent"] == "clinical_safety_guard"


def test_scenario_4_caregiver_monitors_two_assigned_patients_only(client, db_session):
    # Create caregiver + 2 assigned patients + 1 unassigned patient
    cg_reg = client.post(
        "/api/auth/register",
        json={"full_name": "Caregiver One", "email": "cg1@example.com", "password": "Password123!", "role": "caregiver"},
    )
    cg_headers = {"Authorization": f"Bearer {cg_reg.json()['access_token']}"}
    cg_id = cg_reg.json()["user"]["id"]

    _, p1_id, _, _ = _create_patient_with_due_med(client, email="p1_cg@example.com", med_name="Atenolol")
    _, p2_id, _, _ = _create_patient_with_due_med(client, email="p2_cg@example.com", med_name="Atorvastatin")
    _, p3_id, _, _ = _create_patient_with_due_med(client, email="p3_unassigned@example.com", med_name="SecretMed")

    db_session.add(CaregiverAssignment(caregiver_id=cg_id, patient_id=p1_id, status="active", relationship_label="Father"))
    db_session.add(CaregiverAssignment(caregiver_id=cg_id, patient_id=p2_id, status="active", relationship_label="Mother"))
    db_session.commit()

    summary = client.get("/api/caregivers/summary", headers=cg_headers)
    assert summary.status_code == 200
    assert len(summary.json()["patients"]) == 2

    assist = client.post(
        "/api/caregivers/assistant",
        headers=cg_headers,
        json={"question": "Which patients have unconfirmed doses?"},
    )
    assert assist.status_code == 200
    assert "SecretMed" not in assist.json()["reply"]

    forbidden = client.get(f"/api/caregivers/patients/{p3_id}", headers=cg_headers)
    assert forbidden.status_code == 403


def test_scenario_5_unclear_prescription_flags_uncertainty_and_requires_verification(client, db_session):
    # Simulate OCR output from unclear handwritten note
    parsed = parse_prescription_text_spacy("Rx Metformin daily\nUnclear strength and qty")
    assert parsed["is_prescription"] is True
    assert parsed["medicines"][0]["name"] == "Metformin"
    assert "dosage" in parsed["medicines"][0]["uncertain_fields"]
    assert parsed["medicines"][0]["confidence"] < 1.0

    # Verify DB PrescriptionVerification tracking
    headers, uid, _m, _n = _create_patient_with_due_med(client, email="rx_check@example.com")
    rx = Prescription(
        patient_id=uid,
        file_name="handwritten.jpg",
        verification_status="needs_review",
        extracted_data=parsed,
    )
    db_session.add(rx)
    db_session.commit()

    upd = client.put(f"/api/prescriptions/{rx.id}", headers=headers, json={"verification_status": "verified"})
    assert upd.status_code == 200
    vers = client.get(f"/api/prescriptions/{rx.id}/verifications", headers=headers)
    assert vers.status_code == 200
    assert vers.json()[0]["verification_status"] == "verified"


def test_scenario_6_offline_sync_idempotent_dedup(client):
    headers, _uid, med, now = _create_patient_with_due_med(client, email="offline_sync@example.com")
    logs_before = client.get("/api/adherence/history", headers=headers).json()
    assert len(logs_before) == 0

    sched_iso = (now - timedelta(minutes=10)).replace(second=0, microsecond=0).isoformat()
    payload = {
        "events": [
            {
                "client_event_id": "offline_evt_unique_1",
                "event_type": "dose_taken",
                "event_payload": {"medication_id": med["id"], "scheduled_for": sched_iso},
            }
        ]
    }

    sync1 = client.post("/api/sync/push", headers=headers, json=payload)
    assert sync1.status_code == 200
    assert sync1.json()["processed"] == 1
    assert sync1.json()["skipped_duplicates"] == 0

    # Re-pushing identical client_event_id must skip duplicate without second stock deduction
    sync2 = client.post("/api/sync/push", headers=headers, json=payload)
    assert sync2.status_code == 200
    assert sync2.json()["processed"] == 0
    assert sync2.json()["skipped_duplicates"] == 1

    med_after = client.get(f"/api/medications/{med['id']}", headers=headers).json()
    assert med_after["quantity_available"] == 19.0


def test_scenario_8_escalation_and_scenario_9_schedule_versioning_and_scenario_10_admin(client, db_session):
    headers, uid, med, now = _create_patient_with_due_med(client, email="sched_ver@example.com")

    # Record a historical dose first
    past_iso = (now - timedelta(minutes=10)).replace(second=0, microsecond=0).isoformat()
    client.post(
        "/api/doses/new/taken",
        headers=headers,
        json={"medication_id": med["id"], "scheduled_for": past_iso},
    )

    # Scenario 9: Update medication dosage & schedule -> previous version closes, historical log stays unchanged
    upd = client.put(
        f"/api/medications/{med['id']}",
        headers=headers,
        json={"dosage": "1000 mg", "times": ["09:30", "21:30"], "timezone": "UTC"},
    )
    assert upd.status_code == 200
    versions = client.get(f"/api/medications/{med['id']}/schedule-versions", headers=headers)
    assert versions.status_code == 200
    assert len(versions.json()) >= 2
    assert versions.json()[0]["effective_until"] is None
    assert versions.json()[1]["effective_until"] is not None
    # Historical dose log still untouched
    hist = client.get("/api/adherence/history", headers=headers).json()
    assert len(hist) == 1
    assert hist[0]["status"] == "taken"

    # Scenario 8: Unconfirmed -> caregiver escalation on an unlogged overdue dose
    cg_reg = client.post(
        "/api/auth/register",
        json={"full_name": "Caregiver Esc", "email": "cg_esc@example.com", "password": "Password123!", "role": "caregiver"},
    )
    cg_id = cg_reg.json()["user"]["id"]
    db_session.add(CaregiverAssignment(caregiver_id=cg_id, patient_id=uid, status="active"))
    # Set overdue schedule 90 mins ago for med
    overdue_time = (now - timedelta(minutes=90)).strftime("%H:%M:00")
    db_session.add(
        MedicationSchedule(
            medication_id=med["id"],
            patient_id=uid,
            time_of_day=overdue_time,
            days_of_week=[0, 1, 2, 3, 4, 5, 6],
            timezone="UTC",
            is_active=True,
        )
    )
    db_session.commit()

    res = process_medication_reminders(db_session, now=now)
    assert res["missed"] >= 1
    cg_notifs = db_session.query(Notification).filter(Notification.user_id == cg_id).all()
    assert len(cg_notifs) >= 1

    # Scenario 10: Admin language services & notification channels visibility
    client.post("/api/auth/demo", json={"timezone": "UTC"})
    admin_headers, _ = _auth_header(client, "admin@pillsync.demo", "Admin@123", "admin")
    lang_srv = client.get("/api/admin/language-services", headers=admin_headers)
    assert lang_srv.status_code == 200
    assert lang_srv.json()["total_languages_cataloged"] >= 22
    channels = client.get("/api/admin/channels", headers=admin_headers)
    assert channels.status_code == 200
    assert any(c["channel"] == "whatsapp" for c in channels.json())

    # WhatsApp preference + delivery logging works cleanly without check constraint failures
    wa_pref = client.put("/api/notifications/preferences", headers=headers, json={"whatsapp_enabled": True})
    assert wa_pref.status_code == 200
    assert wa_pref.json()["whatsapp_enabled"] is True

    from app.services.notification_service import dispatch_notification
    from app.models.enhancements import NotificationDeliveryLog
    from app.models.notification import NotificationDelivery

    n = dispatch_notification(
        db_session,
        user_id=uid,
        title="WhatsApp test",
        message="Check refill stock.",
        notification_type="refill",
    )
    db_session.commit()
    wa_deliveries = (
        db_session.query(NotificationDelivery)
        .filter(NotificationDelivery.notification_id == n.id, NotificationDelivery.channel == "whatsapp")
        .all()
    )
    wa_logs = (
        db_session.query(NotificationDeliveryLog)
        .filter(NotificationDeliveryLog.notification_id == n.id, NotificationDeliveryLog.channel == "whatsapp")
        .all()
    )
    assert len(wa_deliveries) == 1
    assert len(wa_logs) == 1
    assert wa_deliveries[0].status == "not_configured"


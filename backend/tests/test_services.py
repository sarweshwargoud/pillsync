from datetime import datetime, timedelta, timezone
from app.services.analytics_service import summarize_adherence
from app.services.ocr_service import parse_prescription_text_spacy
from app.services.refill_service import predict_refill
from app.services.reminder_service import process_medication_reminders
from app.utils.time_utils import zoned_to_utc


def test_refill_prediction_arithmetic():
    p = predict_refill(
        quantity_available=60,
        dose_quantity=1,
        doses_per_day=2,
        units_taken_in_window=0,
        history_days=0,
        low_stock_days=7,
        refill_lead_days=5,
        today="2026-12-02",
    )
    assert p["daily_use"] == 2
    assert p["days_remaining"] == 30
    assert p["depletion_date"] == "2027-01-01"
    assert p["refill_date"] == "2026-12-27"
    assert p["status"] == "ok"


def test_refill_prediction_observed_stretches_supply():
    p = predict_refill(
        quantity_available=20,
        dose_quantity=1,
        doses_per_day=2,
        units_taken_in_window=14,
        history_days=14,
        low_stock_days=7,
        refill_lead_days=5,
        today="2026-12-02",
    )
    assert p["basis"] == "observed"
    assert p["daily_use"] == 1
    assert p["days_remaining"] == 20


def test_refill_prediction_statuses():
    base = dict(dose_quantity=1, doses_per_day=1, units_taken_in_window=0, history_days=0, low_stock_days=7, refill_lead_days=5, today="2026-12-02")
    assert predict_refill(quantity_available=6, **base)["status"] == "low"
    assert predict_refill(quantity_available=3, **base)["status"] == "critical"
    assert predict_refill(quantity_available=0, **base)["status"] == "out"


def test_timezone_conversion_matches_client():
    assert zoned_to_utc("2026-12-02", "08:00", "Asia/Kolkata").isoformat().startswith("2026-12-02T02:30:00")
    assert zoned_to_utc("2026-07-01", "09:00", "America/New_York").isoformat().startswith("2026-07-01T13:00:00")


def test_adherence_summary_ignores_future_and_snoozed():
    class FakeLog:
        def __init__(self, status, scheduled_for):
            self.status = status
            self.scheduled_for = scheduled_for

    now = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)
    logs = [
        FakeLog("taken", datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc)),
        FakeLog("taken", datetime(2026, 12, 1, 20, 0, tzinfo=timezone.utc)),
        FakeLog("taken", datetime(2026, 12, 2, 8, 0, tzinfo=timezone.utc)),
        FakeLog("missed", datetime(2026, 12, 2, 9, 0, tzinfo=timezone.utc)),
        FakeLog("snoozed", datetime(2026, 12, 2, 11, 0, tzinfo=timezone.utc)),
        FakeLog("taken", datetime(2026, 12, 2, 20, 0, tzinfo=timezone.utc)),
    ]
    summary = summarize_adherence(logs, now)
    assert summary["taken"] == 3
    assert summary["missed"] == 1
    assert summary["rate"] == 75.0


def test_spacy_prescription_parser():
    raw = """
    Dr. Sarah Jenkins
    Patient: Alex Morgan
    Date: 2026-12-01
    1. Metformin 500 mg BD with food for 30 days, 60 tablets
    2. Lisinopril 10 mg OD after food
    """
    parsed = parse_prescription_text_spacy(raw)
    assert parsed["is_prescription"] is True
    assert len(parsed["medicines"]) == 2
    assert parsed["medicines"][0]["name"] == "Metformin"
    assert parsed["medicines"][0]["dosage"] == "500 mg"
    assert parsed["medicines"][0]["frequency"] == "twice_daily"
    assert parsed["medicines"][0]["food_instructions"] == "with_food"
    assert parsed["medicines"][1]["name"] == "Lisinopril"
    assert parsed["medicines"][1]["frequency"] == "once_daily"


def test_reminder_engine_runs_idempotently(db_session):
    res1 = process_medication_reminders(db_session)
    res2 = process_medication_reminders(db_session)
    assert "ran_at" in res1
    # Running again immediately should not duplicate notifications
    assert res2["reminders"] == 0
    assert res2["low_stock"] == 0
    assert res2["expiry"] == 0


def test_gemini_assistant_and_ocr_wiring(db_session, monkeypatch):
    from types import SimpleNamespace
    from app.core.config import settings
    from app.models.user import Profile
    from app.services import ai_service, gemini_service, ocr_service

    patient = db_session.query(Profile).filter(Profile.email == "patient@pillsync.demo").first()
    assert patient is not None

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-gemini-key")

    captured = {}

    class FakeInteractions:
        def create(self, **kwargs):
            captured["kwargs"] = kwargs
            if "response_format" in kwargs:
                return SimpleNamespace(
                    output_text='{"is_prescription": true, "legibility": "clear", "prescriber": "Dr. Rao", "prescription_date": "2026-12-08", "patient_name": "Alex Morgan", "raw_text": "Metformin 500 mg", "medicines": [{"name": "Metformin", "dosage": "500 mg", "dose_quantity": 1, "quantity": 30, "frequency": "twice_daily", "times_per_day": 2, "duration_days": 15, "food_instructions": "with_food", "instructions": "Take with meals", "uncertain_fields": []}]}'
                )
            return SimpleNamespace(output_text="Take Metformin 500 mg at 8:30 AM and 8:00 PM with food.")

    monkeypatch.setattr(gemini_service, "_get_client", lambda: SimpleNamespace(interactions=FakeInteractions()))

    res = ai_service.ask_health_assistant(
        db_session,
        patient.id,
        [{"role": "user", "content": "When should I take Metformin?"}],
    )
    assert res["provider"] == "gemini"
    assert "Metformin" in res["reply"]
    assert captured["kwargs"]["model"] == settings.GEMINI_MODEL
    assert captured["kwargs"]["store"] is False

    # Multimodal OCR extraction fallback when Tesseract isn't invoked
    monkeypatch.setattr(ocr_service, "extract_text_with_tesseract", lambda *_a, **_kw: "")
    extracted = ocr_service.recognize_prescription_bytes(b"fake-image-bytes", "image/jpeg")
    assert extracted["is_prescription"] is True
    assert extracted["medicines"][0]["name"] == "Metformin"
    assert captured["kwargs"]["response_format"]["mime_type"] == "application/json"

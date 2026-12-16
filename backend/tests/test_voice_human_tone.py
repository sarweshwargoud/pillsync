from app.services.voice_service import _humanize_spoken_text, _join_natural


def test_humanize_spoken_text_strips_markdown_and_expands_units():
    raw = (
        "**Schedule summary:**\n"
        "- **Metformin 500 mg** (8:00 AM) — after food; ~5 days left\n"
        "- Adherence: 85% & n/a [view](https://example.com)"
    )
    spoken = _humanize_spoken_text(raw, "en")

    assert "*" not in spoken
    assert "[" not in spoken and "https://" not in spoken
    assert "(" not in spoken and ")" not in spoken
    assert ";" not in spoken
    assert "500 milligrams" in spoken
    assert "at 8:00 AM" in spoken
    assert "about 5 days left" in spoken
    assert "85 percent" in spoken
    assert "not available yet" in spoken


def test_humanize_spoken_text_preserves_clock_times_and_telugu_hindi():
    spoken_te = _humanize_spoken_text("Metformin (8:00 AM) ~5 రోజులు; 90%", "te")
    assert "(" not in spoken_te
    assert "8:00 AM" in spoken_te
    assert "సుమారు 5" in spoken_te
    assert "90 శాతం" in spoken_te

    spoken_hi = _humanize_spoken_text("* **Amlodipine** (9:00 PM) ~3 दिन; 100%", "hi")
    assert "*" not in spoken_hi
    assert "9:00 PM" in spoken_hi
    assert "लगभग 3" in spoken_hi
    assert "100 प्रतिशत" in spoken_hi


def test_join_natural_connectors():
    assert _join_natural(["Metformin", "Amlodipine", "Atorvastatin"], "en") == "Metformin, Amlodipine, and Atorvastatin"
    assert _join_natural(["Metformin", "Amlodipine"], "en") == "Metformin and Amlodipine"
    assert _join_natural(["Metformin", "Amlodipine"], "te") == "Metformin మరియు Amlodipine"
    assert _join_natural(["Metformin", "Amlodipine"], "hi") == "Metformin और Amlodipine"


def test_voice_interact_returns_human_spoken_text(client, db_session):
    from datetime import datetime, timedelta, timezone

    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Voice Tone Patient",
            "email": "voice_tone@example.com",
            "password": "Password123!",
            "role": "patient",
            "timezone": "UTC",
        },
    )
    assert reg.status_code == 201, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    now = datetime.now(timezone.utc)
    hhmm = (now - timedelta(minutes=10)).strftime("%H:%M")
    med_res = client.post(
        "/api/medications",
        headers=headers,
        json={
            "name": "Metformin",
            "dosage": "500 mg",
            "category": "Diabetes",
            "food_instructions": "after_food",
            "quantity_available": 20,
            "dose_quantity": 1,
            "unit": "tablet",
            "frequency": "once_daily",
            "start_date": now.date().isoformat(),
            "times": [hhmm],
            "days_of_week": [0, 1, 2, 3, 4, 5, 6],
            "timezone": "UTC",
        },
    )
    assert med_res.status_code == 201, med_res.text

    res = client.post(
        "/api/voice/interact",
        headers=headers,
        json={"transcript": "What medicines should I take today?", "language": "en"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert "Metformin" in body["reply"]
    assert "Metformin" in body["spoken_text"]
    assert "(" not in body["spoken_text"]
    assert ";" not in body["spoken_text"]
    assert "already taken" in body["spoken_text"].lower()

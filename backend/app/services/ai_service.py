from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.user import Profile
from app.services.analytics_service import summarize_adherence
from app.services.gemini_service import generate_text as gemini_generate_text
from app.services.refill_service import predict_refill, scheduled_doses_per_day
from app.utils.time_utils import add_days_ymd, diff_days_ymd, dow_js, safe_zoneinfo, ymd_in_tz, zoned_to_utc

ASSISTANT_INSTRUCTIONS = """You are the PillSync Health Assistant. You help one patient understand their OWN medication records in PillSync.
You may answer questions about: their medication schedules, today's and upcoming doses, dose history, refill status and adherence summaries.
Strict safety rules:
- Never prescribe, recommend, start, stop or switch any medicine.
- Never recommend changing a dose, timing or frequency, even if asked. Say the patient should ask their doctor or pharmacist.
- Never diagnose conditions or interpret symptoms. For symptoms, side effects or emergencies, tell them to contact a healthcare professional (or emergency services if urgent).
- Never invent medicine facts. Use only the records provided below. If something is not in the records, say clearly that it isn't available in PillSync.
- Do not discuss other people's data.
Style: warm, concise, plain language. Use short bullet lists for schedules. Use times exactly as given.
End answers that touch on clinical decisions with: "This isn't medical advice — please check with your doctor or pharmacist." """


def _fmt_time_12h(hhmm: str) -> str:
    parts = hhmm.split(":")
    h = int(parts[0])
    m = parts[1] if len(parts) > 1 else "00"
    suffix = "PM" if h >= 12 else "AM"
    h12 = 12 if h % 12 == 0 else h % 12
    return f"{h12}:{m.zfill(2)} {suffix}"


def build_patient_context(db: Session, patient_id: str) -> str:
    now = datetime.now(timezone.utc)
    since_30 = now - timedelta(days=30)
    profile = db.get(Profile, patient_id)
    meds = db.query(Medication).filter(Medication.patient_id == patient_id).all()
    schedules = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient_id).all()
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == patient_id, DoseLog.scheduled_for >= since_30)
        .order_by(DoseLog.scheduled_for.desc())
        .limit(2000)
        .all()
    )

    tz_name = profile.timezone if profile and profile.timezone else "UTC"
    tz = safe_zoneinfo(tz_name)
    today = ymd_in_tz(now, tz_name)
    tomorrow = add_days_ymd(today, 1)

    week_logs = [
        l for l in logs
        if (l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)) > now - timedelta(days=7)
    ]
    week = summarize_adherence(week_logs, now)
    month = summarize_adherence(logs, now)
    local_now_str = now.astimezone(tz).strftime("%A, %B %d, %Y at %I:%M %p")

    lines = [
        f"Patient: {profile.full_name if profile else 'Unknown'}. Current local time: {local_now_str} ({tz_name}).",
        f"Adherence (taken / (taken+missed), past doses only): last 7 days {week['rate'] if week['rate'] is not None else 'n/a'}% ({week['taken']} taken, {week['missed']} missed); last 30 days {month['rate'] if month['rate'] is not None else 'n/a'}% ({month['taken']} taken, {month['missed']} missed).",
        "\nMEDICINES:",
    ]
    if not meds:
        lines.append("- none recorded")

    window_start_14 = now - timedelta(days=14)
    for m in meds:
        m_scheds = [s for s in schedules if s.medication_id == m.id]
        times = [_fmt_time_12h(s.time_of_day) for s in m_scheds]
        doses_per_day = scheduled_doses_per_day(m_scheds)
        history_days = min(14, max(0, diff_days_ymd(today, m.start_date)))
        units_taken = sum(
            float(l.quantity_consumed or 0)
            for l in logs
            if l.medication_id == m.id
            and l.status == "taken"
            and (l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)) >= window_start_14
        )
        pred = predict_refill(
            quantity_available=float(m.quantity_available),
            dose_quantity=float(m.dose_quantity),
            doses_per_day=doses_per_day,
            units_taken_in_window=units_taken,
            history_days=history_days,
            low_stock_days=m.low_stock_days,
            refill_lead_days=m.refill_lead_days,
            today=today,
        )
        m_adh = summarize_adherence([l for l in logs if l.medication_id == m.id], now)
        refill_text = (
            f"about {pred['days_remaining']} days left, runs out {pred['depletion_date']}, refill by {pred['refill_date']}"
            if pred["days_remaining"] is not None
            else "no refill estimate"
        )
        lines.append(
            f"- {m.name} {m.dosage} ({m.category}); {m.dose_quantity} {m.unit} per dose; "
            f"times: {', '.join(times) or 'as needed'}; food: {m.food_instructions}; "
            f"{'active' if m.is_active else 'paused'}; course {m.start_date} to {m.end_date or 'ongoing'}; "
            f"stock {m.quantity_available} {m.unit}s; {refill_text}; "
            f"30-day adherence {m_adh['rate'] if m_adh['rate'] is not None else 'n/a'}%"
            + (f"; notes: {m.notes}" if m.notes else "")
        )

    lines.append("\nTODAY AND TOMORROW'S DOSES:")
    log_by_key = {
        (l.medication_id, int((l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)).timestamp())): l
        for l in logs
    }
    med_by_id = {m.id: m for m in meds}
    for ymd in (today, tomorrow):
        from datetime import date
        d_obj = date.fromisoformat(ymd)
        dow = dow_js(d_obj)
        for s in schedules:
            if not s.is_active or dow not in (s.days_of_week or []):
                continue
            m = med_by_id.get(s.medication_id)
            if not m or not m.is_active or d_obj < m.start_date or (m.end_date and d_obj > m.end_date):
                continue
            at = zoned_to_utc(ymd, s.time_of_day, s.timezone or tz_name)
            log = log_by_key.get((m.id, int(at.timestamp())))
            st = log.status if log else ("upcoming" if at > now else "due")
            lines.append(f"- {ymd} {_fmt_time_12h(s.time_of_day)} {m.name} {m.dosage}: {st}")

    lines.append("\nRECENT DOSE RECORDS (latest 25):")
    for l in logs[:25]:
        m = med_by_id.get(l.medication_id)
        dt_str = (l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)).astimezone(tz).strftime("%b %d, %I:%M %p")
        lines.append(f"- {dt_str} {m.name if m else '?'}: {l.status}")

    return "\n".join(lines)


def ask_health_assistant(db: Session, patient_id: str, messages: list[dict]) -> dict:
    context = build_patient_context(db, patient_id)
    system_prompt = f"{ASSISTANT_INSTRUCTIONS}\n\nPATIENT RECORDS:\n{context}"

    if settings.gemini_configured:
        history_text = "\n".join(
            f"{'Patient' if m.get('role') == 'user' else 'Assistant'}: {m.get('content', '')}"
            for m in messages
            if m.get("content")
        )
        reply, err = gemini_generate_text(history_text or "Hello", system_instruction=system_prompt)
        if reply:
            return {"reply": reply, "provider": "gemini"}
        if not settings.OPENAI_API_KEY:
            return {"error": err or "Gemini request failed."}

    if settings.OPENAI_API_KEY:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            api_messages = [
                {"role": "system", "content": system_prompt},
                *[{"role": m["role"], "content": m["content"]} for m in messages],
            ]
            resp = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                messages=api_messages,
                temperature=0.3,
            )
            reply = resp.choices[0].message.content or "I could not generate a response right now."
            return {"reply": reply, "provider": "openai"}
        except Exception as exc:
            return {"error": f"Assistant request failed: {str(exc)}"}

    return {
        "error": "AI Assistant is not configured. Set GEMINI_API_KEY (or OPENAI_API_KEY) in backend/.env."
    }

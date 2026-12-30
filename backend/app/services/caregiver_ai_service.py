from datetime import date, datetime, timedelta, timezone
from typing import Any
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.user import CaregiverAssignment, Profile
from app.services.analytics_service import summarize_adherence
from app.services.gemini_service import generate_text as gemini_generate_text
from app.services.refill_service import predict_refill, scheduled_doses_per_day
from app.utils.time_utils import diff_days_ymd, dow_js, ymd_in_tz, zoned_to_utc


def build_caregiver_daily_summary(db: Session, caregiver_id: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    assignments = (
        db.query(CaregiverAssignment)
        .filter(CaregiverAssignment.caregiver_id == caregiver_id, CaregiverAssignment.status == "active")
        .all()
    )
    if not assignments:
        return {
            "summary_text": "You have no active patients assigned yet.",
            "patients": [],
            "totals": {"scheduled": 0, "taken": 0, "unconfirmed": 0, "missed": 0},
        }

    patient_ids = [a.patient_id for a in assignments]
    meds = db.query(Medication).filter(Medication.patient_id.in_(patient_ids), Medication.is_active.is_(True)).all()
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id.in_(patient_ids), MedicationSchedule.is_active.is_(True)).all()
    since = now - timedelta(days=2)
    logs = db.query(DoseLog).filter(DoseLog.patient_id.in_(patient_ids), DoseLog.scheduled_for >= since).all()
    log_by_key = {
        (l.medication_id, int((l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)).timestamp())): l
        for l in logs
    }

    per_patient = []
    tot_sched = tot_taken = tot_unconf = tot_missed = 0

    for a in assignments:
        p = a.patient
        if not p:
            continue
        tz = p.timezone or "UTC"
        today = ymd_in_tz(now, tz)
        d_obj = date.fromisoformat(today)
        dow = dow_js(d_obj)
        p_meds = {m.id: m for m in meds if m.patient_id == p.id}
        p_scheds = [s for s in scheds if s.patient_id == p.id]

        scheduled_cnt = taken_cnt = unconf_cnt = missed_cnt = 0
        for s in p_scheds:
            m = p_meds.get(s.medication_id)
            if not m or dow not in (s.days_of_week or []) or d_obj < m.start_date or (m.end_date and d_obj > m.end_date):
                continue
            at = zoned_to_utc(today, s.time_of_day, s.timezone or tz)
            scheduled_cnt += 1
            log = log_by_key.get((m.id, int(at.timestamp())))
            if log:
                if log.status == "taken":
                    taken_cnt += 1
                elif log.status == "missed":
                    missed_cnt += 1
                elif log.status in ("unconfirmed", "snoozed"):
                    unconf_cnt += 1
            elif at <= now:
                unconf_cnt += 1

        tot_sched += scheduled_cnt
        tot_taken += taken_cnt
        tot_unconf += unconf_cnt
        tot_missed += missed_cnt

        rel = f"{a.relationship} ({p.full_name})" if a.relationship else p.full_name
        per_patient.append(
            {
                "patient_id": p.id,
                "patient_name": p.full_name,
                "relationship": a.relationship,
                "scheduled": scheduled_cnt,
                "taken": taken_cnt,
                "unconfirmed": unconf_cnt,
                "missed": missed_cnt,
                "sentence": f"Today, {rel} has {scheduled_cnt} scheduled dose(s): {taken_cnt} confirmed, {unconf_cnt} awaiting confirmation, {missed_cnt} missed.",
            }
        )

    summary_text = (
        f"Across {len(per_patient)} assigned patient(s) today: {tot_sched} scheduled dose(s) — "
        f"{tot_taken} confirmed, {tot_unconf} awaiting confirmation, and {tot_missed} missed."
    )
    return {
        "summary_text": summary_text,
        "patients": per_patient,
        "totals": {
            "scheduled": tot_sched,
            "taken": tot_taken,
            "unconfirmed": tot_unconf,
            "missed": tot_missed,
        },
    }


def ask_caregiver_assistant(db: Session, caregiver_id: str, question: str, previous_questions: list[str] | None = None) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    q = question.strip()
    low = q.lower()
    summary = build_caregiver_daily_summary(db, caregiver_id)

    assignments = (
        db.query(CaregiverAssignment)
        .filter(CaregiverAssignment.caregiver_id == caregiver_id, CaregiverAssignment.status == "active")
        .all()
    )
    if not assignments:
        return {"reply": "You currently have no assigned patients.", "scope_patient_count": 0}

    patient_ids = [a.patient_id for a in assignments]
    meds = db.query(Medication).filter(Medication.patient_id.in_(patient_ids), Medication.is_active.is_(True)).all()
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id.in_(patient_ids), MedicationSchedule.is_active.is_(True)).all()
    since_14 = now - timedelta(days=14)
    logs_14 = db.query(DoseLog).filter(DoseLog.patient_id.in_(patient_ids), DoseLog.scheduled_for >= since_14).all()

    # Check if caregiver asked about a specific patient by name or relationship
    matched_patient = None
    for a in assignments:
        if not a.patient:
            continue
        pname = a.patient.full_name.lower()
        rel = (a.relationship or "").lower()
        if pname in low or any(part in low for part in pname.split() if len(part) >= 3) or (rel and rel in low):
            matched_patient = a.patient
            break

    if any(k in low for k in ("unconfirmed", "awaiting", "missed", "follow-up", "follow up")):
        flagged = [p for p in summary["patients"] if p["unconfirmed"] > 0 or p["missed"] > 0]
        if not flagged:
            return {
                "reply": "All due doses across your assigned patients are currently confirmed.",
                "scope_patient_count": len(assignments),
            }
        lines = [f"- {p['patient_name']}: {p['unconfirmed']} awaiting confirmation, {p['missed']} missed" for p in flagged]
        return {
            "reply": "Patients needing follow-up today:\n" + "\n".join(lines),
            "scope_patient_count": len(assignments),
        }

    if any(k in low for k in ("refill", "low stock", "stock", "running out")):
        low_lines = []
        for a in assignments:
            p = a.patient
            if not p:
                continue
            today_ymd = ymd_in_tz(now, p.timezone or "UTC")
            for m in [x for x in meds if x.patient_id == p.id]:
                ms = [s for s in scheds if s.medication_id == m.id]
                dpd = scheduled_doses_per_day(ms)
                hist_days = min(14, max(0, diff_days_ymd(today_ymd, m.start_date)))
                units = sum(float(l.quantity_consumed or 0) for l in logs_14 if l.medication_id == m.id and l.status == "taken")
                pred = predict_refill(
                    quantity_available=float(m.quantity_available),
                    dose_quantity=float(m.dose_quantity),
                    doses_per_day=dpd,
                    units_taken_in_window=units,
                    history_days=hist_days,
                    low_stock_days=m.low_stock_days,
                    refill_lead_days=m.refill_lead_days,
                    today=today_ymd,
                )
                if pred["status"] in ("low", "critical", "out") or (pred["days_remaining"] is not None and pred["days_remaining"] <= 7):
                    low_lines.append(f"- {p.full_name} — {m.name}: {int(m.quantity_available)} {m.unit} left (~{pred['days_remaining']} days)")
        if not low_lines:
            return {"reply": "No medicines across your assigned patients need refilling this week.", "scope_patient_count": len(assignments)}
        return {"reply": "Medicines needing refill attention this week:\n" + "\n".join(low_lines), "scope_patient_count": len(assignments)}

    if "history" in low and matched_patient:
        p_logs = [l for l in logs_14 if l.patient_id == matched_patient.id]
        adh = summarize_adherence(p_logs, now)
        rate = f"{adh['rate']}%" if adh["rate"] is not None else "n/a"
        return {
            "reply": f"{matched_patient.full_name}'s 14-day medication history: adherence is {rate} ({adh['taken']} taken, {adh['missed']} missed).",
            "scope_patient_count": len(assignments),
        }

    if "summarize" in low or "summary" in low or "today" in low:
        lines = [summary["summary_text"], *[f"- {p['sentence']}" for p in summary["patients"]]]
        return {"reply": "\n".join(lines), "scope_patient_count": len(assignments)}

    context_lines = [summary["summary_text"], *[p["sentence"] for p in summary["patients"]]]
    system_prompt = (
        "You are PillSync Caregiver Assistant. Answer strictly using the assigned patients' data below. "
        "Speak warmly in brief, natural sentences. Lead with the answer and avoid jargon. "
        "Never suggest altering dosages or prescriptions.\n\nDATA:\n" + "\n".join(context_lines)
    )

    if previous_questions:
        q = f"Earlier questions (context only): {previous_questions!r}\nCurrent question: {q}"
    if settings.gemini_configured:
        reply, _err = gemini_generate_text(q, system_instruction=system_prompt, max_output_tokens=600)
        if reply:
            return {"reply": reply, "scope_patient_count": len(assignments)}

    if settings.OPENAI_API_KEY:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            resp = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": q},
                ],
                temperature=0.2,
            )
            reply = (resp.choices[0].message.content or "").strip()
            if reply:
                return {"reply": reply, "scope_patient_count": len(assignments)}
        except Exception:
            pass

    lines = [summary["summary_text"], *[f"- {p['sentence']}" for p in summary["patients"]]]
    return {"reply": "\n".join(lines), "scope_patient_count": len(assignments)}

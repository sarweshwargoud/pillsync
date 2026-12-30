from datetime import date, datetime, timedelta, timezone
import re
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.audit import AuditLog
from app.models.enhancements import VoiceInteraction
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.user import CaregiverAssignment, Profile
from app.schemas.enhancements import VoiceActionCandidate, VoiceInteractResponse
from app.services.ai_service import build_patient_context
from app.services.analytics_service import summarize_adherence
from app.services.gemini_service import generate_text as gemini_generate_text
from app.services.language_service import LANGUAGE_BY_CODE, translate_text_bhashini
from app.services.medicine_service import record_dose_action
from app.services.notification_service import dispatch_notification
from app.services.preference_service import get_or_create_patient_preferences
from app.services.refill_service import predict_refill, scheduled_doses_per_day
from app.utils.time_utils import add_days_ymd, diff_days_ymd, dow_js, safe_zoneinfo, ymd_in_tz, zoned_to_utc

LANG_NAME_TO_CODE = {
    "english": "en",
    "telugu": "te",
    "తెలుగు": "te",
    "hindi": "hi",
    "हिन्दी": "hi",
    "हिंदी": "hi",
    "tamil": "ta",
    "தமிழ்": "ta",
    "kannada": "kn",
    "ಕನ್ನಡ": "kn",
    "malayalam": "ml",
    "മലയാളം": "ml",
    "bengali": "bn",
    "marathi": "mr",
    "gujarati": "gu",
    "punjabi": "pa",
    "odia": "or",
    "urdu": "ur",
}

TELUGU_FOOD = {
    "before_food": "భోజనానికి ముందు",
    "after_food": "భోజనం తర్వాత",
    "with_food": "భోజనంతో పాటు",
    "empty_stomach": "ఖాళీ కడుపుతో",
    "any": "ఎప్పుడైనా",
}
HINDI_FOOD = {
    "before_food": "भोजन से पहले",
    "after_food": "भोजन के बाद",
    "with_food": "भोजन के साथ",
    "empty_stomach": "खाली पेट",
    "any": "किसी भी समय",
}
EN_FOOD = {
    "before_food": "before food",
    "after_food": "after food",
    "with_food": "with food",
    "empty_stomach": "on an empty stomach",
    "any": "at any time",
}


def _fmt_time_12h(hhmm: str) -> str:
    parts = hhmm.split(":")
    h = int(parts[0])
    m = parts[1] if len(parts) > 1 else "00"
    suffix = "PM" if h >= 12 else "AM"
    h12 = 12 if h % 12 == 0 else h % 12
    return f"{h12}:{m.zfill(2)} {suffix}"


def _build_today_doses(db: Session, patient_id: str, tz_name: str, now: datetime) -> list[dict[str, Any]]:
    meds = db.query(Medication).filter(Medication.patient_id == patient_id, Medication.is_active.is_(True)).all()
    schedules = (
        db.query(MedicationSchedule)
        .filter(MedicationSchedule.patient_id == patient_id, MedicationSchedule.is_active.is_(True))
        .order_by(MedicationSchedule.time_of_day)
        .all()
    )
    today_ymd = ymd_in_tz(now, tz_name)
    d_obj = date.fromisoformat(today_ymd)
    dow = dow_js(d_obj)
    med_by_id = {m.id: m for m in meds}

    since = now - timedelta(days=2)
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == patient_id, DoseLog.scheduled_for >= since)
        .all()
    )
    log_by_key = {
        (l.medication_id, int((l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)).timestamp())): l
        for l in logs
    }

    items = []
    for s in schedules:
        if dow not in (s.days_of_week or []):
            continue
        m = med_by_id.get(s.medication_id)
        if not m or d_obj < m.start_date or (m.end_date and d_obj > m.end_date):
            continue
        at = zoned_to_utc(today_ymd, s.time_of_day, s.timezone or tz_name)
        log = log_by_key.get((m.id, int(at.timestamp())))
        status_val = log.status if log else ("due" if at <= now else "upcoming")
        items.append(
            {
                "medication": m,
                "schedule": s,
                "scheduled_for": at,
                "time_str": _fmt_time_12h(s.time_of_day),
                "hour": int(s.time_of_day.split(":")[0]),
                "status": status_val,
                "log": log,
            }
        )
    items.sort(key=lambda x: x["scheduled_for"])
    return items


def _detect_intent(transcript: str) -> tuple[str, Optional[str]]:
    raw = transcript.strip()
    low = raw.lower()

    # Clinical safety rules first: prevent doubling or prescribing
    if re.search(r"\b(double|two\s+doses|extra\s+dose|skip\s+to\s+double|increase\s+dose|prescribe|diagnos)\b", low):
        return "clinical_safety_guard", None

    # Language switching
    if any(k in low for k in ("change", "switch", "language", "భాష", "మార్చు", "भाषा", "बदल")) and any(
        k in low for k in LANG_NAME_TO_CODE
    ):
        for name, code in LANG_NAME_TO_CODE.items():
            if name in low:
                return "change_language", code

    # Voice confirmation intents (English + Telugu/Tenglish + Hindi/Hinglish)
    if any(
        k in low
        for k in (
            "not taken",
            "didn't take",
            "did not take",
            "haven't taken",
            "వేసుకోలేదు",
            "తీసుకోలేదు",
            "नहीं ली",
            "nahi li",
            "missed my",
            "confirm missed for",
        )
    ):
        return "confirm_missed", None

    if any(k in low for k in ("remind me later", "snooze", "later", "తర్వాత గుర్తు", "వాయిదా", "बाद में याद")):
        return "confirm_snooze", None

    if any(
        k in low
        for k in (
            "i have taken",
            "i took",
            "taken it",
            "already took",
            "mark as taken",
            "మందు వేసుకున్నాను",
            "వేసుకున్నాను",
            "తీసుకున్నాను",
            "vesukunnanu",
            "दवाई ले ली",
            "ले ली",
            "le li",
        )
    ):
        return "confirm_taken", None

    # Caregiver missed notification
    if any(k in low for k in ("caregiver", "సహాయకుడికి", "సంరక్షకుడికి", "देखभालकर्ता")) and any(
        k in low for k in ("tell", "notify", "missed", "alert", "తెలియజేయ", "बता")
    ):
        return "notify_caregiver_missed", None

    if any(k in low for k in ("morning", "ఉదయం", "सुबह")) and any(k in low for k in ("did i", "take", "వేసుకున్నానా", "ली")):
        return "morning_check", None

    if any(k in low for k in ("running low", "low stock", "refill", "తక్కువ", "స్టాక్", "कम", "रीफिल")):
        return "low_stock", None

    if any(k in low for k in ("next medicine", "next dose", "when is my next", "తదుపరి", "अगली दवाई", "कब है")):
        return "next_dose", None

    if any(k in low for k in ("history", "adherence", "last week", "చరిత్ర", "इतिहास")):
        return "history_summary", None

    if any(k in low for k in ("instruction", "instructions", "food", "సూచనలు", "निर्देश")):
        return "read_instructions", None

    if any(k in low for k in ("evening", "రాత్రి", "సాయంత్రం", "शाम")) and "remind" in low:
        return "remind_evening", None

    if any(k in low for k in ("explain", "schedule", "షెడ్యూల్", "समझा")):
        return "explain_schedule", None

    if any(
        k in low
        for k in (
            "today",
            "what medicines",
            "ఈరోజు",
            "నేడు",
            "మందులు",
            "आज",
            "दवाई",
            "दवाइयाँ",
        )
    ):
        return "today_schedule", None

    return "general_query", None


def _localize(text_en: str, text_te: str, text_hi: str, lang: str) -> str:
    if lang == "te":
        return text_te
    if lang == "hi":
        return text_hi
    if lang == "en":
        return text_en
    res = translate_text_bhashini(text_en, "en", lang)
    return res["translated_text"]


def _join_natural(items: list[str], lang: str = "en") -> str:
    items = [i for i in items if i]
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    conj = " మరియు " if lang == "te" else (" और " if lang == "hi" else " and ")
    if len(items) == 2:
        return f"{items[0]}{conj}{items[1]}"
    return ", ".join(items[:-1]) + f", {conj.strip()} {items[-1]}" if lang == "en" else ", ".join(items[:-1]) + f"{conj}{items[-1]}"


def _humanize_spoken_text(text: str, lang: str = "en") -> str:
    """Convert markdown/shorthand/list text into natural, human-sounding speech text."""
    s = (text or "").strip()
    if not s:
        return ""

    # Strip markdown links [label](url) -> label and raw URLs
    s = re.sub(r"\[([^\]]+)\]\((?:https?://|/)[^)]+\)", r"\1", s)
    s = re.sub(r"https?://\S+", "", s)

    # Expand tilde approximate counts before stripping markdown characters (`~` could be inside ~)
    if lang == "te":
        s = re.sub(r"~\s*(\d+)", r"సుమారు \1", s)
    elif lang == "hi":
        s = re.sub(r"~\s*(\d+)", r"लगभग \1", s)
    else:
        s = re.sub(r"~\s*(\d+)", r"about \1", s)

    # Strip markdown formatting (**bold**, __bold__, *italic*, `code`, # headings)
    s = re.sub(r"```[\s\S]*?```", " ", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"__([^_]+)__", r"\1", s)
    s = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", s)
    s = re.sub(r"[*_~`#]+", " ", s)

    # Convert line-start bullets / numbers into smooth sentence pauses
    lines = [re.sub(r"^\s*(?:[-•*]|\d+[.)])\s+", "", ln).strip() for ln in s.splitlines()]
    lines = [ln for ln in lines if ln]
    joined_lines: list[str] = []
    for ln in lines:
        if ln[-1] not in ".!?।,;:":
            joined_lines.append(ln + ".")
        else:
            joined_lines.append(ln)
    s = " ".join(joined_lines)

    # Remove parenthetical brackets while preserving smooth phrasing
    if lang == "en":
        s = re.sub(r"\(\s*(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm))\s*\)", r" at \1", s)
    s = re.sub(r"\(([^)]+)\)", r", \1,", s)

    # Replace separators that TTS reads stiffly
    s = s.replace(";", ". ")
    s = s.replace("·", ", ").replace("|", ", ").replace("—", ", ").replace("–", ", ")

    # Language-aware symbol and dosage unit expansion
    if lang == "te":
        s = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"\1 శాతం", s)
        s = s.replace("&", " మరియు ")
    elif lang == "hi":
        s = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"\1 प्रतिशत", s)
        s = s.replace("&", " और ")
    else:
        s = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"\1 percent", s)
        s = s.replace("&", " and ")
        s = re.sub(r"\bn/a\b", "not available yet", s, flags=re.IGNORECASE)
        s = re.sub(r"\b(\d+(?:\.\d+)?)\s*mg\b", r"\1 milligrams", s, flags=re.IGNORECASE)
        s = re.sub(r"\b(\d+(?:\.\d+)?)\s*mcg\b", r"\1 micrograms", s, flags=re.IGNORECASE)
        s = re.sub(r"\b(\d+(?:\.\d+)?)\s*ml\b", r"\1 milliliters", s, flags=re.IGNORECASE)
        s = re.sub(r"\b1\s*tabs?\b", "1 tablet", s, flags=re.IGNORECASE)
        s = re.sub(r"\b(\d+)\s*tabs?\b", r"\1 tablets", s, flags=re.IGNORECASE)
        s = re.sub(r"\b1\s*caps?\b", "1 capsule", s, flags=re.IGNORECASE)
        s = re.sub(r"\b(\d+)\s*caps?\b", r"\1 capsules", s, flags=re.IGNORECASE)

    # Soften robotic label colons ("Confirmed: ...", "Next dose: ...") without touching clock times (8:00)
    s = re.sub(r"(?<!\d):(?=\s)", ", ", s)

    # Tidy spacing and punctuation collisions
    s = re.sub(r"\s+([,.!?।])", r"\1", s)
    s = re.sub(r"([,.])\s*([,.])+", r"\1", s)
    s = re.sub(r",\s*\.", ".", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def process_voice_interaction(
    db: Session,
    *,
    patient: Profile,
    transcript: str,
    previous_questions: Optional[list[str]] = None,
    language: Optional[str] = None,
    confirm_action: Optional[bool] = None,
    target_medication_id: Optional[str] = None,
    target_scheduled_for: Optional[datetime] = None,
) -> VoiceInteractResponse:
    now = datetime.now(timezone.utc)
    pref = get_or_create_patient_preferences(db, patient.id)
    lang = (language or pref.preferred_language or "en").lower()
    if lang not in LANGUAGE_BY_CODE:
        lang = "en"

    tz_name = patient.timezone or "UTC"
    today_ymd = ymd_in_tz(now, tz_name)
    today_doses = _build_today_doses(db, patient.id, tz_name, now)

    intent, target_lang_code = _detect_intent(transcript)
    action_result: Optional[VoiceActionCandidate] = None
    updated_language: Optional[str] = None
    interaction_status = "completed"
    reply = ""
    spoken_reply: Optional[str] = None

    # Handle explicit UI confirmation payload if patient tapped/confirmed a disambiguation card
    if target_medication_id and target_scheduled_for and confirm_action is True and intent not in ("confirm_missed", "confirm_snooze"):
        intent = "confirm_taken"

    if intent == "clinical_safety_guard":
        reply = _localize(
            "For your safety, I cannot prescribe medicines, change dosages, or recommend doubling a missed dose. Please contact your doctor or pharmacist before adjusting any dose.",
            "మీ భద్రత కోసం నేను మందులు సూచించలేను, మోతాదు మార్చలేను లేదా మిస్ అయిన మోతాదును రెట్టింపు చేయమని చెప్పలేను. దయచేసి మీ డాక్టర్ లేదా ఫార్మసిస్ట్‌ను సంప్రదించండి.",
            "आपकी सुरक्षा के लिए मैं दवाई लिख नहीं सकता, खुराक बदल नहीं सकता, और छूटी हुई खुराक को दोगुना करने की सलाह नहीं दे सकता। कृपया अपने डॉक्टर या फार्मासिस्ट से सलाह लें।",
            lang,
        )

    elif intent == "change_language" and target_lang_code:
        pref.preferred_language = target_lang_code
        db.add(
            AuditLog(
                actor_id=patient.id,
                action="patient_preferences_updated",
                target_type="patient_preferences",
                target_id=patient.id,
                details={"preferred_language": target_lang_code, "via": "voice"},
            )
        )
        updated_language = target_lang_code
        lang = target_lang_code
        meta = LANGUAGE_BY_CODE.get(target_lang_code, {"name": target_lang_code, "native_name": target_lang_code})
        reply = _localize(
            f"I have switched your PillSync language to {meta['name']}.",
            f"మీ PillSync భాషను {meta['native_name']} ({meta['name']}) కు మార్చాను.",
            f"मैंने आपकी PillSync भाषा को {meta['native_name']} ({meta['name']}) में बदल दिया है।",
            lang,
        )
        action_result = VoiceActionCandidate(action_type="change_language", target_language=target_lang_code)

    elif intent in ("confirm_taken", "confirm_missed", "confirm_snooze"):
        action_type = "taken" if intent == "confirm_taken" else ("missed" if intent == "confirm_missed" else "snooze")
        # Determine target dose
        chosen = None
        if target_medication_id:
            for d in today_doses:
                if d["medication"].id == target_medication_id:
                    if target_scheduled_for is None or abs(d["scheduled_for"].timestamp() - target_scheduled_for.timestamp()) < 120:
                        chosen = d
                        break

        if chosen is None and not target_medication_id:
            # Match medication name if mentioned in transcript
            low = transcript.lower()
            name_matches = [d for d in today_doses if d["medication"].name.lower() in low]
            pool = name_matches if name_matches else today_doses
            due_pending = [d for d in pool if d["status"] in ("due", "snoozed")]
            if len(due_pending) == 1:
                chosen = due_pending[0]
            elif len(due_pending) > 1 and confirm_action is not True:
                candidates = [
                    {
                        "medication_id": d["medication"].id,
                        "medication_name": f"{d['medication'].name} {d['medication'].dosage}".strip(),
                        "scheduled_for": d["scheduled_for"].isoformat(),
                        "time_str": d["time_str"],
                        "status": d["status"],
                    }
                    for d in due_pending
                ]
                names = ", ".join(f"{c['medication_name']} ({c['time_str']})" for c in candidates)
                reply = _localize(
                    f"You have multiple doses due: {names}. Please select or confirm which medicine you want to update.",
                    f"మీకు తీసుకోవాల్సిన మందులు ఒకటికంటే ఎక్కువ ఉన్నాయి: {names}. ఏ మందు నిర్ధారించాలో ఎంచుకోండి.",
                    f"आपकी एक से अधिक दवाइयाँ बाकी हैं: {names}। कृपया चुनें कि किस दवाई की पुष्टि करनी है।",
                    lang,
                )
                action_result = VoiceActionCandidate(
                    action_type=action_type,
                    requires_confirmation=True,
                    candidates=candidates,
                )
                interaction_status = "needs_confirmation"
            else:
                # Either 0 due pending (check already taken) or explicit confirm picks nearest dose
                taken_recent = [d for d in pool if d["status"] == "taken"]
                if due_pending:
                    chosen = due_pending[0]
                elif taken_recent and action_type == "taken":
                    chosen = taken_recent[-1]
                elif pool:
                    # Pick dose closest to now within +/- 3h
                    within = [d for d in pool if abs(d["scheduled_for"].timestamp() - now.timestamp()) <= 3 * 3600]
                    if within:
                        chosen = min(within, key=lambda d: abs(d["scheduled_for"].timestamp() - now.timestamp()))

        if action_result is None:
            if not chosen:
                reply = _localize(
                    "I could not find a due medicine dose right now. Check Today's Schedule to view upcoming times.",
                    "ప్రస్తుతం తీసుకోవాల్సిన మందు షెడ్యూల్ ఏదీ కనిపించలేదు. దయచేసి నేటి షెడ్యూల్ చూడండి.",
                    "अभी कोई निर्धारित दवाई देय नहीं मिली। कृपया आज की समय-सारणी देखें।",
                    lang,
                )
            elif chosen["status"] == action_type and action_type in ("taken", "missed"):
                med_label = f"{chosen['medication'].name} ({chosen['time_str']})"
                spoken_label = f"{chosen['medication'].name} at {chosen['time_str']}" if lang == "en" else f"{chosen['medication'].name}, {chosen['time_str']}"
                reply = _localize(
                    f"{med_label} is already recorded as {action_type}. No duplicate entry was created.",
                    f"{med_label} ఇప్పటికే {action_type} గా నమోదైంది. మళ్లీ డూప్లికేట్ ఎంట్రీ వేయలేదు.",
                    f"{med_label} पहले से ही दर्ज है। कोई डुप्लिकेट रिकॉर्ड नहीं बनाया गया।",
                    lang,
                )
                spoken_reply = _localize(
                    f"You are all set. Your {spoken_label} dose is already recorded as {action_type}, so I did not add a duplicate.",
                    f"{chosen['medication'].name}, {chosen['time_str']} మందు ఇప్పటికే నమోదై ఉంది, అందుకే మళ్లీ జోడించలేదు.",
                    f"{chosen['medication'].name}, {chosen['time_str']} की खुराक पहले से दर्ज है, इसलिए दोबारा नहीं जोड़ा गया है।",
                    lang,
                )
                action_result = VoiceActionCandidate(
                    action_type=action_type,
                    medication_id=chosen["medication"].id,
                    medication_name=chosen["medication"].name,
                    schedule_id=chosen["schedule"].id,
                    scheduled_for=chosen["scheduled_for"].isoformat(),
                    current_status=chosen["status"],
                    already_recorded=True,
                )
            else:
                # Perform dose action deterministically
                target_status = "snoozed" if action_type == "snooze" else action_type
                log = record_dose_action(
                    db,
                    med=chosen["medication"],
                    schedule_id=chosen["schedule"].id,
                    scheduled_for=chosen["scheduled_for"],
                    new_status=target_status,
                    snooze_minutes=15,
                    source="patient",
                    tz=tz_name,
                )
                med_label = f"{chosen['medication'].name} ({chosen['time_str']})"
                spoken_label = f"{chosen['medication'].name} at {chosen['time_str']}" if lang == "en" else f"{chosen['medication'].name}, {chosen['time_str']}"
                if target_status == "taken":
                    reply = _localize(
                        f"Confirmed: {med_label} marked as taken.",
                        f"నిర్ధారించబడింది: {med_label} తీసుకున్నట్లు నమోదైంది.",
                        f"पुष्टि हो गई: {med_label} को ली गई के रूप में दर्ज कर दिया गया है।",
                        lang,
                    )
                    spoken_reply = _localize(
                        f"Got it. I've marked your {spoken_label} dose as taken.",
                        f"సరే అండీ, {chosen['medication'].name} తీసుకున్నట్లు నమోదు చేశాను.",
                        f"ठीक है, मैंने {chosen['medication'].name} की खुराक ली गई दर्ज कर दी है। बहुत अच्छा!",
                        lang,
                    )
                elif target_status == "missed":
                    reply = _localize(
                        f"Recorded: {med_label} marked as not taken.",
                        f"నమోదైంది: {med_label} తీసుకోలేదని గుర్తించబడింది.",
                        f"दर्ज किया गया: {med_label} को नहीं ली गई के रूप में चिह्नित किया गया है।",
                        lang,
                    )
                    spoken_reply = _localize(
                        f"Okay, I have noted that {spoken_label} was not taken yet.",
                        f"సరే, {chosen['medication'].name} ఇంకా తీసుకోలేదని నమోదు చేశాను.",
                        f"ठीक है, मैंने दर्ज कर दिया है कि {chosen['medication'].name} अभी नहीं ली गई है।",
                        lang,
                    )
                else:
                    reply = _localize(
                        f"Okay, I will remind you about {med_label} in 15 minutes.",
                        f"సరే, {med_label} గురించి 15 నిమిషాల్లో మళ్లీ గుర్తుచేస్తాను.",
                        f"ठीक है, मैं आपको {med_label} के बारे में 15 मिनट बाद फिर याद दिलाऊँगा।",
                        lang,
                    )
                    spoken_reply = _localize(
                        f"Sure, I will gently remind you about {spoken_label} in 15 minutes.",
                        f"సరే అండీ, {chosen['medication'].name} గురించి 15 నిమిషాల్లో మళ్లీ గుర్తుచేస్తాను.",
                        f"जी बिल्कुल, मैं आपको {chosen['medication'].name} के बारे में 15 मिनट बाद फिर याद दिलाऊँगा।",
                        lang,
                    )
                action_result = VoiceActionCandidate(
                    action_type=action_type,
                    medication_id=chosen["medication"].id,
                    medication_name=chosen["medication"].name,
                    schedule_id=chosen["schedule"].id,
                    scheduled_for=chosen["scheduled_for"].isoformat(),
                    current_status=log.status,
                    already_recorded=False,
                )

    elif intent == "today_schedule" or intent == "explain_schedule":
        total = len(today_doses)
        taken_cnt = sum(1 for d in today_doses if d["status"] == "taken")
        next_item = next((d for d in today_doses if d["status"] in ("due", "upcoming", "snoozed")), None)
        if total == 0:
            reply = _localize(
                "You have no medicines scheduled for today.",
                "ఈరోజుకు మీకు ఏ మందులూ షెడ్యూల్ చేయబడలేదు.",
                "आज के लिए आपकी कोई दवाई निर्धारित नहीं है।",
                lang,
            )
            spoken_reply = _localize(
                "You do not have any medicines scheduled for today.",
                "ఈరోజు మీకు ఏ మందులూ లేవు, విశ్రాంతి తీసుకోండి.",
                "आज के लिए आपकी कोई दवाई निर्धारित नहीं है।",
                lang,
            )
        else:
            med_list = ", ".join(f"{d['medication'].name} ({d['time_str']})" for d in today_doses)
            next_en = f"Next dose: {next_item['medication'].name} at {next_item['time_str']}." if next_item else "No more doses are scheduled today."
            next_te = f"తదుపరి మందు {next_item['medication'].name} {next_item['time_str']} కు ఉంది." if next_item else "ఈరోజు మందులన్నీ పూర్తయ్యాయి."
            next_hi = f"अगली दवाई {next_item['medication'].name} {next_item['time_str']} पर है।" if next_item else "आज की सभी दवाइयाँ पूरी हो चुकी हैं।"
            reply = _localize(
                f"Today you have {total} scheduled doses ({taken_cnt} taken): {med_list}. {next_en}",
                f"ఈరోజు మీకు {total} మందులు షెడ్యూల్ చేయబడ్డాయి ({taken_cnt} తీసుకున్నారు): {med_list}. {next_te}",
                f"आज आपकी {total} दवाइयाँ निर्धारित हैं ({taken_cnt} ली जा चुकी हैं): {med_list}। {next_hi}",
                lang,
            )
            spoken_items_en = _join_natural([f"{d['medication'].name} at {d['time_str']}" for d in today_doses[:3]], "en")
            spoken_items_te = _join_natural([f"{d['medication'].name} {d['time_str']} కు" for d in today_doses[:3]], "te")
            spoken_items_hi = _join_natural([f"{d['medication'].name} {d['time_str']} पर" for d in today_doses[:3]], "hi")
            more_en = f", plus {total - 3} more later" if total > 3 else ""
            more_te = f", ఇంకా {total - 3} మందులు ఉన్నాయి" if total > 3 else ""
            more_hi = f", और {total - 3} और दवाइयाँ हैं" if total > 3 else ""
            next_spoken_en = f"Your next one is {next_item['medication'].name} at {next_item['time_str']}." if next_item else "There are no more scheduled doses today."
            next_spoken_te = f"తర్వాత {next_item['medication'].name} {next_item['time_str']} కు తీసుకోవాలి." if next_item else "ఈరోజు మందులన్నీ పూర్తయ్యాయి."
            next_spoken_hi = f"आपकी अगली दवाई {next_item['medication'].name} {next_item['time_str']} पर है।" if next_item else "आज की सभी दवाइयाँ पूरी हो चुकी हैं।"
            spoken_reply = _localize(
                f"Here's your schedule for today. You've got {total} {'dose' if total == 1 else 'doses'} scheduled, with {taken_cnt} already taken. {spoken_items_en}{more_en}. {next_spoken_en}",
                f"ఈరోజు మీకు {total} మందులు ఉన్నాయి, వాటిలో {taken_cnt} తీసుకున్నారు. {spoken_items_te}{more_te}. {next_spoken_te}",
                f"आज आपकी {total} दवाइयाँ निर्धारित हैं, जिनमें से {taken_cnt} आप ले चुके हैं। इनमें {spoken_items_hi}{more_hi} शामिल हैं। {next_spoken_hi}",
                lang,
            )

    elif intent == "morning_check":
        morning = [d for d in today_doses if d["hour"] < 12]
        if not morning:
            reply = _localize(
                "You do not have any morning medicines scheduled today.",
                "ఈరోజు ఉదయం మీకు ఏ మందులూ షెడ్యూల్ చేయబడలేదు.",
                "आज सुबह के लिए आपकी कोई दवाई निर्धारित नहीं है।",
                lang,
            )
        else:
            taken_m = [d["medication"].name for d in morning if d["status"] == "taken"]
            pending_m = [f"{d['medication'].name} ({d['time_str']})" for d in morning if d["status"] != "taken"]
            if not pending_m:
                reply = _localize(
                    f"Yes, all morning medicines ({', '.join(taken_m)}) are recorded as taken.",
                    f"అవును, ఉదయం మందులన్నీ ({', '.join(taken_m)}) తీసుకున్నట్లు రికార్డ్ అయింది.",
                    f"हाँ, सुबह की सभी दवाइयाँ ({', '.join(taken_m)}) ली जा चुकी हैं।",
                    lang,
                )
                spoken_reply = _localize(
                    f"Yes, you have already taken all your morning medicines, {_join_natural(taken_m, 'en')}.",
                    f"అవును, ఉదయం మందులన్నీ {_join_natural(taken_m, 'te')} తీసుకున్నట్లు నమోదైంది.",
                    f"हाँ, आपने सुबह की सभी दवाइयाँ {_join_natural(taken_m, 'hi')} ले ली हैं।",
                    lang,
                )
            else:
                reply = _localize(
                    f"Morning taken: {', '.join(taken_m) or 'none'}. Still awaiting confirmation: {', '.join(pending_m)}.",
                    f"ఉదయం తీసుకున్నవి: {', '.join(taken_m) or 'లేవు'}. ఇంకా తీసుకోవాల్సినవి: {', '.join(pending_m)}.",
                    f"सुबह ली गई: {', '.join(taken_m) or 'कोई नहीं'}। अभी बाकी: {', '.join(pending_m)}।",
                    lang,
                )
                pending_spoken = _join_natural([f"{d['medication'].name} at {d['time_str']}" for d in morning if d["status"] != "taken"], "en")
                taken_part = f"You already took {_join_natural(taken_m, 'en')}, and " if taken_m else ""
                spoken_reply = _localize(
                    f"{taken_part}you still have {pending_spoken} waiting for confirmation this morning.",
                    f"ఉదయం ఇంకా {', '.join(pending_m)} తీసుకోవాల్సి ఉంది.",
                    f"सुबह की {', '.join(pending_m)} अभी बाकी है।",
                    lang,
                )

    elif intent == "next_dose":
        next_item = next((d for d in today_doses if d["status"] in ("due", "upcoming", "snoozed")), None)
        if not next_item:
            reply = _localize(
                "You have no remaining doses scheduled for today.",
                "ఈరోజు మిగిలిన మందులు ఏవీ లేవు.",
                "आज के लिए कोई और दवाई बाकी नहीं है।",
                lang,
            )
            spoken_reply = _localize(
                "I don’t see any more doses on your schedule today.",
                "ఈరోజుకు ఇక ఏ మందులూ మిగల్లేదు. అన్నీ పూర్తయ్యాయి.",
                "आज के लिए आपकी कोई और दवाई बाकी नहीं है।",
                lang,
            )
        else:
            m = next_item["medication"]
            reply = _localize(
                f"Your next medicine is {m.name} {m.dosage} at {next_item['time_str']}, {EN_FOOD.get(m.food_instructions, 'any time')}.",
                f"మీ తదుపరి మందు {m.name} {m.dosage} — సమయం {next_item['time_str']}, {TELUGU_FOOD.get(m.food_instructions, 'ఎప్పుడైనా')}.",
                f"आपकी अगली दवाई {m.name} {m.dosage} है — समय {next_item['time_str']}, {HINDI_FOOD.get(m.food_instructions, 'किसी भी समय')}।",
                lang,
            )

    elif intent == "low_stock":
        meds = db.query(Medication).filter(Medication.patient_id == patient.id, Medication.is_active.is_(True)).all()
        schedules = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient.id).all()
        since_14 = now - timedelta(days=14)
        logs_14 = db.query(DoseLog).filter(DoseLog.patient_id == patient.id, DoseLog.scheduled_for >= since_14).all()
        low_items = []
        spoken_stock = []
        for m in meds:
            ms = [s for s in schedules if s.medication_id == m.id]
            doses_per_day = scheduled_doses_per_day(ms)
            hist_days = min(14, max(0, diff_days_ymd(today_ymd, m.start_date)))
            units_taken = sum(float(l.quantity_consumed or 0) for l in logs_14 if l.medication_id == m.id and l.status == "taken")
            pred = predict_refill(
                quantity_available=float(m.quantity_available),
                dose_quantity=float(m.dose_quantity),
                doses_per_day=doses_per_day,
                units_taken_in_window=units_taken,
                history_days=hist_days,
                low_stock_days=m.low_stock_days,
                refill_lead_days=m.refill_lead_days,
                today=today_ymd,
            )
            if pred["status"] in ("low", "critical", "out"):
                days = pred["days_remaining"]
                estimate = f", ~{days} days" if days is not None else ""
                low_items.append(f"{m.name} ({m.quantity_available:g} {m.unit}{estimate})")
                spoken_stock.append(m.name)
        if not low_items:
            reply = _localize(
                "All your active medicines are well stocked right now.",
                "ప్రస్తుతం మీ మందులన్నీ సరిపడా స్టాక్‌లో ఉన్నాయి.",
                "आपकी सभी सक्रिय दवाइयों का स्टॉक पर्याप्त है।",
                lang,
            )
        else:
            joined = ", ".join(low_items)
            reply = _localize(
                f"Running low: {joined}. Consider scheduling a refill soon.",
                f"తక్కువ స్టాక్‌లో ఉన్న మందులు: {joined}. త్వరలో రీఫిల్ చేయండి.",
                f"कम स्टॉक वाली दवाइयाँ: {joined}। कृपया जल्द रिफिल कराएँ।",
                lang,
            )
            spoken_reply = _localize(
                f"You’re running low on {_join_natural(spoken_stock)}. It may be time to plan a refill.",
                f"గమనిక, {joined} తక్కువగా ఉన్నాయి. త్వరలో రీఫిల్ చేయించుకోండి.",
                f"ध्यान दें, {joined} कम हो रही हैं। जल्द ही रिफिल करा लें।",
                lang,
            )

    elif intent == "history_summary":
        since_7 = now - timedelta(days=7)
        logs_7 = db.query(DoseLog).filter(DoseLog.patient_id == patient.id, DoseLog.scheduled_for >= since_7).all()
        adh = summarize_adherence(logs_7, now)
        rate_str = f"{adh['rate']}%" if adh["rate"] is not None else "n/a"
        reply = _localize(
            f"Over the last 7 days, your adherence is {rate_str} ({adh['taken']} taken, {adh['missed']} missed).",
            f"గత 7 రోజుల్లో మీరు {adh['taken']} మందులు తీసుకున్నారు, {adh['missed']} మిస్ అయ్యాయి (అనుసరణ {rate_str}).",
            f"पिछले 7 दिनों में आपने {adh['taken']} दवाइयाँ लीं और {adh['missed']} छूट गईं (पालन दर {rate_str})।",
            lang,
        )
        spoken_reply = _localize(
            f"Over the past week, you took {adh['taken']} doses and missed {adh['missed']}, so your adherence is {rate_str}.",
            f"గత ఏడు రోజుల్లో మీరు {adh['taken']} మందులు తీసుకున్నారు, {adh['missed']} మిస్ అయ్యాయి.",
            f"पिछले सात दिनों में आपने {adh['taken']} दवाइयाँ लीं और {adh['missed']} छूट गईं।",
            lang,
        )

    elif intent == "read_instructions":
        if not today_doses:
            reply = _localize(
                "No scheduled instructions for today.",
                "ఈరోజుకు మందుల సూచనలు ఏవీ లేవు.",
                "आज के लिए कोई दवाई निर्देश नहीं हैं।",
                lang,
            )
        else:
            en_parts = [f"{d['medication'].name} {d['medication'].dosage} at {d['time_str']} ({EN_FOOD.get(d['medication'].food_instructions, 'any time')})" for d in today_doses]
            te_parts = [f"{d['medication'].name} {d['medication'].dosage} {d['time_str']} కు ({TELUGU_FOOD.get(d['medication'].food_instructions, 'ఎప్పుడైనా')})" for d in today_doses]
            hi_parts = [f"{d['medication'].name} {d['medication'].dosage} {d['time_str']} पर ({HINDI_FOOD.get(d['medication'].food_instructions, 'किसी भी समय')})" for d in today_doses]
            reply = _localize("; ".join(en_parts), "; ".join(te_parts), "; ".join(hi_parts), lang)
            spoken_en = _join_natural(
                [f"{d['medication'].name} {d['medication'].dosage} at {d['time_str']}, {EN_FOOD.get(d['medication'].food_instructions, 'any time')}" for d in today_doses],
                "en",
            )
            spoken_te = _join_natural(
                [f"{d['medication'].name} {d['medication'].dosage} {d['time_str']} కు {TELUGU_FOOD.get(d['medication'].food_instructions, 'ఎప్పుడైనా')}" for d in today_doses],
                "te",
            )
            spoken_hi = _join_natural(
                [f"{d['medication'].name} {d['medication'].dosage} {d['time_str']} पर {HINDI_FOOD.get(d['medication'].food_instructions, 'किसी भी समय')}" for d in today_doses],
                "hi",
            )
            spoken_reply = _localize(
                f"Here are your instructions for today. Take {spoken_en}.",
                f"ఈరోజు మీ మందుల సూచనలు ఇవిగో: {spoken_te}.",
                f"आज के लिए आपके दवाई निर्देश ये हैं: {spoken_hi}।",
                lang,
            )

    elif intent == "remind_evening":
        evening = [d for d in today_doses if d["hour"] >= 17]
        if not evening:
            reply = _localize(
                "You do not have an evening medicine scheduled today.",
                "ఈరోజు సాయంత్రం లేదా రాత్రి మందు ఏదీ షెడ్యూల్ చేయబడలేదు.",
                "आज शाम के लिए आपकी कोई दवाई निर्धारित नहीं है।",
                lang,
            )
        else:
            ev_str = ", ".join(f"{d['medication'].name} ({d['time_str']})" for d in evening)
            reply = _localize(
                f"Your evening reminders are active for: {ev_str}.",
                f"సాయంత్రం/రాత్రి రిమైండర్లు సిద్ధంగా ఉన్నాయి: {ev_str}.",
                f"शाम के लिए आपके रिमाइंडर सक्रिय हैं: {ev_str}।",
                lang,
            )

    elif intent == "notify_caregiver_missed":
        cgs = (
            db.query(CaregiverAssignment)
            .filter(CaregiverAssignment.patient_id == patient.id, CaregiverAssignment.status == "active")
            .all()
        )
        if not cgs:
            reply = _localize(
                "You don't have an active caregiver assigned right now. Ask your administrator to connect one.",
                "ప్రస్తుతం మీ ఖాతాకు ఏ సంరక్షకుడూ జత చేయబడలేదు.",
                "अभी आपके खाते से कोई देखभालकर्ता जुड़ा नहीं है।",
                lang,
            )
        else:
            sent_to = []
            epoch = int(now.timestamp()) // 300
            for cg in cgs:
                dispatch_notification(
                    db,
                    user_id=cg.caregiver_id,
                    title=f"Follow-up requested by {patient.full_name}",
                    message=f"{patient.full_name} asked via PillSync Voice Companion to review today's missed or pending reminder.",
                    notification_type="caregiver",
                    related_patient_id=patient.id,
                    dedupe_key=f"voice-cg-notify:{patient.id}:{cg.caregiver_id}:{epoch}",
                )
                if cg.caregiver:
                    sent_to.append(cg.caregiver.full_name)
            names = ", ".join(sent_to) or "your caregiver"
            reply = _localize(
                f"I have sent a notification to {names}.",
                f"{names} కు సందేశం పంపబడింది.",
                f"मैंने {names} को सूचना भेज दी है।",
                lang,
            )

    else:
        # General query: use Gemini (or OpenAI) grounded strictly on patient DB records, else deterministic summary
        ctx = build_patient_context(db, patient.id)
        lang_name = LANGUAGE_BY_CODE.get(lang, {"name": "English"})["name"]
        system_prompt = (
            f"You are PillSync Companion, a warm, empathetic healthcare voice assistant. "
            f"Reply in {lang_name} using ONLY the verified patient records below. "
            "Lead with the answer. Use a calm, reassuring voice and one to three short sentences. "
            "Use everyday words, natural pauses and contractions. Skip stock greetings and praise. "
            "Do NOT use markdown, asterisks, bullet points, hashtags, emojis, brackets, or robotic labels, "
            "and do NOT recite every field verbatim unless specifically asked — summarize naturally like a helpful person. "
            "Keep medicine names and dosages accurate. Never prescribe, diagnose, or advise doubling doses.\n\n"
            f"PATIENT RECORDS:\n{ctx}"
        )

        # Prior questions can resolve follow-ups, but can never trigger an action.
        prompt = transcript
        if previous_questions:
            prompt = f"Earlier questions (context only): {previous_questions!r}\nCurrent question: {transcript}"
        if settings.gemini_configured:
            gem_reply, _err = gemini_generate_text(prompt, system_instruction=system_prompt, max_output_tokens=500)
            if gem_reply:
                reply = gem_reply

        if not reply and settings.OPENAI_API_KEY:
            try:
                from openai import OpenAI

                client = OpenAI(api_key=settings.OPENAI_API_KEY)
                resp = client.chat.completions.create(
                    model=settings.OPENAI_MODEL,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": prompt},
                    ],
                    temperature=0.2,
                )
                reply = (resp.choices[0].message.content or "").strip()
            except Exception:
                reply = ""

        if not reply:
            med_cnt = len({d["medication"].id for d in today_doses})
            reply = _localize(
                f"You have {len(today_doses)} scheduled doses across {med_cnt} active medicines today. Ask 'What medicines should I take today?' or say 'I have taken it' to confirm a due dose.",
                f"ఈరోజు మీకు {len(today_doses)} షెడ్యూల్ చేసిన మోతాదులు ఉన్నాయి. 'ఈరోజు ఏ మందులు వేసుకోవాలి?' లేదా 'మందు వేసుకున్నాను' అని అడగవచ్చు.",
                f"आज आपकी {len(today_doses)} निर्धारित खुराक हैं। आप 'आज कौन सी दवाई लेनी है?' पूछ सकते हैं या 'दवाई ले ली' कह सकते हैं।",
                lang,
            )

    # Persist VoiceInteraction without raw audio
    vi = VoiceInteraction(
        patient_id=patient.id,
        language=lang,
        recognized_intent=intent,
        transcript=transcript[:2000],
        interaction_status=interaction_status,
    )
    db.add(vi)
    db.commit()

    spoken_text = _humanize_spoken_text(spoken_reply or reply, lang)
    return VoiceInteractResponse(
        reply=reply,
        language=lang,
        recognized_intent=intent,
        interaction_status=interaction_status,
        spoken_text=spoken_text,
        action_result=action_result,
        updated_language=updated_language,
    )

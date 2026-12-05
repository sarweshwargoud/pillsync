from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.medication import Medication, MedicationSchedule
from app.models.user import Profile
from app.services.reminder_service import process_medication_reminders
from app.utils.time_utils import dow_js, local_date_in_tz, zoned_to_utc

router = APIRouter(prefix="/reminders", tags=["Reminders"])


@router.post("/process")
def trigger_reminder_engine(
    _current_user: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return process_medication_reminders(db)


@router.get("/upcoming")
def list_upcoming_reminders(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    tz = current_user.timezone or "UTC"
    today_local = local_date_in_tz(now, tz)

    rows = (
        db.query(MedicationSchedule, Medication)
        .join(Medication, Medication.id == MedicationSchedule.medication_id)
        .filter(
            MedicationSchedule.patient_id == current_user.id,
            MedicationSchedule.is_active.is_(True),
            Medication.is_active.is_(True),
        )
        .all()
    )

    upcoming = []
    for sched, med in rows:
        for offset in (0, 1):
            d_local = today_local + timedelta(days=offset)
            if dow_js(d_local) not in (sched.days_of_week or []):
                continue
            if d_local < med.start_date or (med.end_date and d_local > med.end_date):
                continue
            due_at = zoned_to_utc(d_local, sched.time_of_day, sched.timezone or tz)
            if due_at > now:
                upcoming.append(
                    {
                        "schedule_id": sched.id,
                        "medication_id": med.id,
                        "medication_name": med.name,
                        "dosage": med.dosage,
                        "scheduled_for": due_at.isoformat(),
                    }
                )
    upcoming.sort(key=lambda x: x["scheduled_for"])
    return upcoming[:20]

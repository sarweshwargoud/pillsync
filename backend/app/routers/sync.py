from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.enhancements import SyncQueue
from app.models.medication import Medication
from app.models.user import Profile
from app.schemas.enhancements import PatientPreferencesUpdate, SyncPushRequest, SyncQueueItemSchema
from app.services.medicine_service import record_dose_action
from app.services.preference_service import get_or_create_patient_preferences

router = APIRouter(prefix="/sync", tags=["Offline Sync"])


@router.get("/status")
def sync_status(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SyncQueue)
        .filter(SyncQueue.user_id == current_user.id)
        .order_by(SyncQueue.created_at.desc())
        .limit(50)
        .all()
    )
    last_synced = next((r.synced_at for r in rows if r.synced_at is not None), None)
    return {
        "last_synced_at": last_synced.isoformat() if last_synced else None,
        "synced_count": sum(1 for r in rows if r.sync_status == "synced"),
        "items": [SyncQueueItemSchema.model_validate(r) for r in rows],
    }


@router.post("/push")
def sync_push(
    payload: SyncPushRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    processed = 0
    skipped_duplicates = 0
    errors = []

    for ev in payload.events:
        existing = (
            db.query(SyncQueue)
            .filter(SyncQueue.user_id == current_user.id, SyncQueue.client_event_id == ev.client_event_id)
            .first()
        )
        if existing and existing.sync_status == "synced":
            skipped_duplicates += 1
            continue

        row = existing or SyncQueue(
            user_id=current_user.id,
            client_event_id=ev.client_event_id,
            event_type=ev.event_type,
            event_payload=ev.event_payload,
            sync_status="synced",
            synced_at=now,
        )
        row.sync_status = "synced"
        row.synced_at = now
        db.add(row)
        db.flush()

        try:
            with db.begin_nested():
                if ev.event_type in ("dose_taken", "dose_missed", "dose_snoozed"):
                    p = ev.event_payload
                    med_id = p.get("medication_id")
                    med = db.get(Medication, med_id) if med_id else None
                    if not med or med.patient_id != current_user.id:
                        row.sync_status = "failed"
                        row.synced_at = None
                        errors.append({"client_event_id": ev.client_event_id, "error": "Medicine not found"})
                        continue
                    sched_for_raw = p.get("scheduled_for")
                    if not isinstance(sched_for_raw, str):
                        raise ValueError("A scheduled instant is required")
                    sched_for = datetime.fromisoformat(sched_for_raw.replace("Z", "+00:00"))
                    status_map = {"dose_taken": "taken", "dose_missed": "missed", "dose_snoozed": "snoozed"}
                    record_dose_action(
                        db,
                        med=med,
                        schedule_id=p.get("schedule_id"),
                        scheduled_for=sched_for,
                        new_status=status_map[ev.event_type],
                        snooze_minutes=int(p.get("snooze_minutes") or 15),
                        source="patient",
                        tz=current_user.timezone or "UTC",
                    )
                elif ev.event_type == "preference_update" and "patient" in current_user.role_names:
                    pref = get_or_create_patient_preferences(db, current_user.id)
                    patch = PatientPreferencesUpdate.model_validate(ev.event_payload)
                    for k, v in patch.model_dump(exclude_unset=True, exclude_none=True).items():
                        setattr(pref, k, v)
            processed += 1
        except Exception:
            row.sync_status = "failed"
            row.synced_at = None
            errors.append({"client_event_id": ev.client_event_id, "error": "Update could not be applied."})

    db.commit()
    return {
        "ok": True,
        "processed": processed,
        "skipped_duplicates": skipped_duplicates,
        "errors": errors,
        "synced_at": now.isoformat(),
    }

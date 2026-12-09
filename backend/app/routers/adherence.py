from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.medication import DoseLog, Medication
from app.models.user import Profile
from app.schemas.medication import DoseActionRequest, DoseLogSchema
from app.services.analytics_service import build_patient_analytics, summarize_adherence
from app.services.medicine_service import (
    assert_patient_permission,
    notify_care_team_event,
    record_clinical_audit,
    record_dose_action,
)

doses_router = APIRouter(prefix="/doses", tags=["Doses"])
adherence_router = APIRouter(prefix="/adherence", tags=["Adherence"])


def _resolve_med_and_action(
    db: Session,
    current_user: Profile,
    dose_id: str,
    payload: Optional[DoseActionRequest],
    target_status: str,
) -> DoseLogSchema:
    existing_log = db.get(DoseLog, dose_id) if dose_id and dose_id not in ("new", "record") else None

    if existing_log:
        assert_patient_permission(db, current_user, existing_log.patient_id, "log_doses")
        med = db.get(Medication, existing_log.medication_id)
        if not med:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
        patient = db.get(Profile, med.patient_id)
        source_val = "patient" if current_user.id == med.patient_id else "caregiver"
        prev_status = existing_log.status
        log = record_dose_action(
            db,
            med=med,
            schedule_id=existing_log.schedule_id,
            scheduled_for=existing_log.scheduled_for,
            new_status=target_status,
            snooze_minutes=payload.snooze_minutes if payload else 15,
            source=source_val,
            tz=(patient.timezone if patient else None) or "UTC",
            prevent_duplicate=bool(payload and payload.prevent_duplicate),
        )
        record_clinical_audit(
            db,
            actor=current_user,
            patient_id=med.patient_id,
            action=f"dose_{target_status}",
            target_type="dose_log",
            target_id=log.id,
            previous_values={"status": prev_status},
            updated_values={"status": log.status, "medication": med.name},
        )
        if current_user.id != med.patient_id:
            notify_care_team_event(
                db,
                patient_id=med.patient_id,
                actor=current_user,
                title="Medication dose recorded",
                patient_message=f"{current_user.full_name} marked a scheduled dose as {target_status}.",
                caregiver_message=f"{patient.full_name if patient else 'Patient'} dose marked {target_status}.",
                medication_id=med.id,
                notification_type="missed_dose" if target_status == "missed" else "reminder",
            )
        db.commit()
        db.refresh(log)
        return DoseLogSchema.model_validate(log)

    if not payload:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dose payload is required")

    med = db.get(Medication, payload.medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    assert_patient_permission(db, current_user, med.patient_id, "log_doses")

    patient = db.get(Profile, med.patient_id)
    source_val = "patient" if current_user.id == med.patient_id else "caregiver"
    log = record_dose_action(
        db,
        med=med,
        schedule_id=payload.schedule_id,
        scheduled_for=payload.scheduled_for,
        new_status=target_status,
        snooze_minutes=payload.snooze_minutes,
        source=source_val,
        tz=(patient.timezone if patient else None) or "UTC",
        prevent_duplicate=payload.prevent_duplicate,
    )
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=med.patient_id,
        action=f"dose_{target_status}",
        target_type="dose_log",
        target_id=log.id,
        updated_values={"status": log.status, "medication": med.name},
    )
    if current_user.id != med.patient_id:
        notify_care_team_event(
            db,
            patient_id=med.patient_id,
            actor=current_user,
            title="Medication dose recorded",
            patient_message=f"{current_user.full_name} marked a scheduled dose as {target_status}.",
            caregiver_message=f"{patient.full_name if patient else 'Patient'} dose marked {target_status}.",
            medication_id=med.id,
            notification_type="missed_dose" if target_status == "missed" else "reminder",
        )
    db.commit()
    db.refresh(log)
    return DoseLogSchema.model_validate(log)


@doses_router.post("/{dose_id}/taken", response_model=DoseLogSchema)
def mark_dose_taken(
    dose_id: str,
    payload: Optional[DoseActionRequest] = None,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    return _resolve_med_and_action(db, current_user, dose_id, payload, "taken")


@doses_router.post("/{dose_id}/missed", response_model=DoseLogSchema)
def mark_dose_missed(
    dose_id: str,
    payload: Optional[DoseActionRequest] = None,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    return _resolve_med_and_action(db, current_user, dose_id, payload, "missed")


@doses_router.post("/{dose_id}/snooze", response_model=DoseLogSchema)
def snooze_dose(
    dose_id: str,
    payload: Optional[DoseActionRequest] = None,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    return _resolve_med_and_action(db, current_user, dose_id, payload, "snoozed")


@adherence_router.get("/history", response_model=list[DoseLogSchema])
def get_adherence_history(
    patient_id: Optional[str] = Query(default=None),
    days: int = Query(default=35, ge=1, le=3650),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_patient_permission(db, current_user, target_patient, "view_history")
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == target_patient, DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .all()
    )
    return [DoseLogSchema.model_validate(l) for l in rows]


@adherence_router.get("/analytics")
def get_adherence_analytics(
    patient_id: Optional[str] = Query(default=None),
    days: int = Query(default=365, ge=1, le=3650),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_patient_permission(db, current_user, target_patient, "view_analytics")
    patient = db.get(Profile, target_patient)
    tz = patient.timezone if patient and patient.timezone else "UTC"
    since = datetime.now(timezone.utc) - timedelta(days=days)
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == target_patient, DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .all()
    )
    series = build_patient_analytics(logs, tz)
    last30_since = datetime.now(timezone.utc) - timedelta(days=30)
    last30_logs = [
        l for l in logs
        if (l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)) > last30_since
    ]
    return {
        **series,
        "summary_30d": summarize_adherence(last30_logs),
    }

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.medication import Medication, MedicationSchedule
from app.models.user import Profile
from app.schemas.medication import ScheduleCreate, ScheduleSchema, ScheduleUpdate
from app.services.medicine_service import (
    assert_can_read_patient,
    assert_patient_permission,
    notify_care_team_event,
    record_clinical_audit,
    record_schedule_version,
)
from app.services.refill_service import sync_inventory_and_prediction

router = APIRouter(prefix="/schedules", tags=["Schedules"])


@router.get("", response_model=list[ScheduleSchema])
def list_schedules(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    rows = (
        db.query(MedicationSchedule)
        .filter(MedicationSchedule.patient_id == target_patient)
        .order_by(MedicationSchedule.time_of_day)
        .all()
    )
    return [ScheduleSchema.model_validate(s) for s in rows]


@router.post("", response_model=ScheduleSchema, status_code=status.HTTP_201_CREATED)
def create_schedule(
    payload: ScheduleCreate,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, payload.medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    assert_patient_permission(db, current_user, med.patient_id, "create_schedules")

    patient = db.get(Profile, med.patient_id)
    hhmmss = payload.time_of_day if len(payload.time_of_day) == 8 else f"{payload.time_of_day}:00"
    sched = MedicationSchedule(
        medication_id=med.id,
        patient_id=med.patient_id,
        time_of_day=hhmmss,
        days_of_week=sorted(set(payload.days_of_week)),
        timezone=payload.timezone or (patient.timezone if patient else None) or "UTC",
        is_active=payload.is_active,
        created_by=current_user.id,
    )
    db.add(sched)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This medicine already has a dose at that time.",
        ) from exc

    sync_inventory_and_prediction(db, med, tz=sched.timezone)
    record_schedule_version(db, med, tz=sched.timezone)
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=med.patient_id,
        action="schedule_created",
        target_type="schedule",
        target_id=sched.id,
        updated_values={"medication_id": med.id, "time_of_day": sched.time_of_day, "days_of_week": sched.days_of_week},
    )
    notify_care_team_event(
        db,
        patient_id=med.patient_id,
        actor=current_user,
        title="Medication schedule updated",
        patient_message=f"{current_user.full_name} added a reminder schedule time.",
        caregiver_message=f"{patient.full_name if patient else 'A patient'} has an updated medication schedule.",
        medication_id=med.id,
    )
    db.commit()
    db.refresh(sched)
    return ScheduleSchema.model_validate(sched)


@router.put("/{schedule_id}", response_model=ScheduleSchema)
def update_schedule(
    schedule_id: str,
    payload: ScheduleUpdate,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    sched = db.get(MedicationSchedule, schedule_id)
    if not sched:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    assert_patient_permission(db, current_user, sched.patient_id, "create_schedules")

    prev = {"time_of_day": sched.time_of_day, "days_of_week": sched.days_of_week, "is_active": sched.is_active}
    if payload.time_of_day is not None:
        sched.time_of_day = payload.time_of_day if len(payload.time_of_day) == 8 else f"{payload.time_of_day}:00"
    if payload.days_of_week is not None:
        sched.days_of_week = sorted(set(payload.days_of_week))
    if payload.timezone is not None:
        sched.timezone = payload.timezone
    if payload.is_active is not None:
        sched.is_active = payload.is_active

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This medicine already has a dose at that time.",
        ) from exc

    med = db.get(Medication, sched.medication_id)
    if med:
        record_schedule_version(db, med, tz=sched.timezone)
        sync_inventory_and_prediction(db, med, tz=sched.timezone)
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=sched.patient_id,
        action="schedule_updated",
        target_type="schedule",
        target_id=sched.id,
        previous_values=prev,
        updated_values={"time_of_day": sched.time_of_day, "days_of_week": sched.days_of_week, "is_active": sched.is_active},
    )
    db.commit()
    db.refresh(sched)
    return ScheduleSchema.model_validate(sched)


@router.delete("/{schedule_id}")
def delete_schedule(
    schedule_id: str,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    sched = db.get(MedicationSchedule, schedule_id)
    if not sched:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    assert_patient_permission(db, current_user, sched.patient_id, "create_schedules")
    med = db.get(Medication, sched.medication_id)
    patient = db.get(Profile, sched.patient_id)
    tz = (patient.timezone if patient else None) or sched.timezone or "UTC"
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=sched.patient_id,
        action="schedule_deleted",
        target_type="schedule",
        target_id=sched.id,
        previous_values={"time_of_day": sched.time_of_day, "medication_id": sched.medication_id},
    )
    db.delete(sched)
    db.flush()
    if med:
        record_schedule_version(db, med, tz=tz)
        sync_inventory_and_prediction(db, med, tz=tz)
    db.commit()
    return {"ok": True}

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.medication import Medication, MedicationSchedule
from app.models.user import Profile
from app.schemas.medication import ScheduleCreate, ScheduleSchema, ScheduleUpdate
from app.services.medicine_service import assert_can_read_patient, record_schedule_version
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
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, payload.medication_id)
    if not med or med.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")

    hhmmss = payload.time_of_day if len(payload.time_of_day) == 8 else f"{payload.time_of_day}:00"
    sched = MedicationSchedule(
        medication_id=med.id,
        patient_id=current_user.id,
        time_of_day=hhmmss,
        days_of_week=sorted(set(payload.days_of_week)),
        timezone=payload.timezone or current_user.timezone or "UTC",
        is_active=payload.is_active,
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
    db.commit()
    db.refresh(sched)
    return ScheduleSchema.model_validate(sched)


@router.put("/{schedule_id}", response_model=ScheduleSchema)
def update_schedule(
    schedule_id: str,
    payload: ScheduleUpdate,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    sched = db.get(MedicationSchedule, schedule_id)
    if not sched or sched.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")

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
    db.commit()
    db.refresh(sched)
    return ScheduleSchema.model_validate(sched)


@router.delete("/{schedule_id}")
def delete_schedule(
    schedule_id: str,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    sched = db.get(MedicationSchedule, schedule_id)
    if not sched or sched.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    med = db.get(Medication, sched.medication_id)
    db.delete(sched)
    db.flush()
    if med:
        record_schedule_version(db, med, tz=current_user.timezone or "UTC")
        sync_inventory_and_prediction(db, med, tz=current_user.timezone or "UTC")
    db.commit()
    return {"ok": True}

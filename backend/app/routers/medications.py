from pathlib import Path
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.enhancements import MedicationScheduleVersion
from app.models.medication import Medication
from app.models.user import Profile
from app.schemas.enhancements import ScheduleVersionSchema
from app.schemas.medication import MedicationCreate, MedicationSchema, MedicationUpdate
from app.services.medicine_service import (
    apply_stock_adjustment,
    assert_can_read_patient,
    record_schedule_version,
    sync_medication_schedules,
)
from app.services.refill_service import sync_inventory_and_prediction

router = APIRouter(prefix="/medications", tags=["Medications"])


@router.get("", response_model=list[MedicationSchema])
def list_medications(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    rows = db.query(Medication).filter(Medication.patient_id == target_patient).order_by(Medication.name).all()
    return [MedicationSchema.model_validate(m) for m in rows]


@router.post("", response_model=MedicationSchema, status_code=status.HTTP_201_CREATED)
def create_medication(
    payload: MedicationCreate,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be after the start date")

    med = Medication(
        patient_id=current_user.id,
        name=payload.name.strip(),
        category=payload.category,
        dosage=payload.dosage.strip(),
        dose_quantity=payload.dose_quantity,
        unit=payload.unit.strip(),
        quantity_available=0.0,
        initial_quantity=0.0,
        frequency=payload.frequency,
        start_date=payload.start_date,
        end_date=payload.end_date,
        food_instructions=payload.food_instructions,
        notes=payload.notes.strip() if payload.notes else None,
        prescription_id=payload.prescription_id,
        image_path=payload.image_path,
        low_stock_days=payload.low_stock_days,
        refill_lead_days=payload.refill_lead_days,
        is_active=payload.is_active,
    )
    db.add(med)
    db.flush()

    tz = payload.timezone or current_user.timezone or "UTC"
    if payload.quantity_available > 0:
        apply_stock_adjustment(
            db,
            med=med,
            actor_id=current_user.id,
            change_amount=payload.quantity_available,
            reason="initial",
            note="Starting stock",
            tz=tz,
        )
    else:
        sync_inventory_and_prediction(db, med, tz=tz)

    if payload.times is not None:
        sync_medication_schedules(
            db,
            med=med,
            times=payload.times,
            days_of_week=payload.days_of_week or [0, 1, 2, 3, 4, 5, 6],
            timezone_str=tz,
        )

    db.commit()
    db.refresh(med)
    return MedicationSchema.model_validate(med)


@router.get("/{medication_id}", response_model=MedicationSchema)
def get_medication(
    medication_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    assert_can_read_patient(db, current_user, med.patient_id)
    return MedicationSchema.model_validate(med)


@router.put("/{medication_id}", response_model=MedicationSchema)
def update_medication(
    medication_id: str,
    payload: MedicationUpdate,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med or med.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")

    data = payload.model_dump(exclude_unset=True, exclude={"times", "days_of_week", "timezone"})
    for field, value in data.items():
        setattr(med, field, value)

    if med.end_date and med.end_date < med.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be after the start date")

    tz = payload.timezone or current_user.timezone or "UTC"
    if payload.times is not None:
        sync_medication_schedules(
            db,
            med=med,
            times=payload.times,
            days_of_week=payload.days_of_week or [0, 1, 2, 3, 4, 5, 6],
            timezone_str=tz,
        )
    else:
        if any(k in data for k in ("dosage", "dose_quantity", "frequency", "food_instructions", "unit")):
            record_schedule_version(db, med, tz=tz)
        sync_inventory_and_prediction(db, med, tz=tz)

    db.commit()
    db.refresh(med)
    return MedicationSchema.model_validate(med)


@router.get("/{medication_id}/schedule-versions", response_model=list[ScheduleVersionSchema])
def list_schedule_versions(
    medication_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    assert_can_read_patient(db, current_user, med.patient_id)
    rows = (
        db.query(MedicationScheduleVersion)
        .filter(MedicationScheduleVersion.medication_id == medication_id)
        .order_by(MedicationScheduleVersion.effective_from.desc())
        .all()
    )
    return [ScheduleVersionSchema.model_validate(v) for v in rows]


@router.delete("/{medication_id}")
def delete_medication(
    medication_id: str,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med or med.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    db.delete(med)
    db.commit()
    return {"ok": True}


@router.post("/{medication_id}/image", response_model=MedicationSchema)
async def upload_medication_image(
    medication_id: str,
    file: UploadFile = File(...),
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med or med.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Choose an image file")
    contents = await file.read()
    if len(contents) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image must be under 10 MB")

    ext = Path(file.filename or "image.jpg").suffix.lower() or ".jpg"
    rel_path = f"{current_user.id}/medicines/{uuid.uuid4()}{ext}"
    dest = Path(settings.UPLOAD_DIR) / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(contents)

    med.image_path = rel_path
    db.commit()
    db.refresh(med)
    return MedicationSchema.model_validate(med)


@router.get("/files/{file_path:path}")
def download_patient_file(
    file_path: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    owner_id = file_path.split("/", 1)[0]
    assert_can_read_patient(db, current_user, owner_id)
    base = Path(settings.UPLOAD_DIR).resolve()
    target = (base / file_path).resolve()
    if not str(target).startswith(str(base)) or not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return FileResponse(target)

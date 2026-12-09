import mimetypes
from pathlib import Path
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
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
    assert_patient_permission,
    notify_care_team_event,
    record_clinical_audit,
    record_schedule_version,
    sync_medication_schedules,
)
from app.services.refill_service import sync_inventory_and_prediction
from app.services.storage_service import read_upload, save_upload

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
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    target_patient = payload.patient_id or current_user.id
    assert_patient_permission(db, current_user, target_patient, "add_medications")
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be after the start date")

    patient = db.get(Profile, target_patient)
    if not patient or "patient" not in patient.role_names:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient account not found")

    # Prevent silent duplicate addition of the same active medication name + dosage
    dup = (
        db.query(Medication)
        .filter(
            Medication.patient_id == target_patient,
            Medication.is_active.is_(True),
            Medication.name.ilike(payload.name.strip()),
            Medication.dosage.ilike(payload.dosage.strip()),
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{dup.name} ({dup.dosage or 'standard'}) is already active for this patient.",
        )

    med = Medication(
        patient_id=target_patient,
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
        created_by=current_user.id,
        verified_by=current_user.id,
    )
    db.add(med)
    db.flush()

    tz = payload.timezone or patient.timezone or "UTC"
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
            created_by=current_user.id,
        )

    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=target_patient,
        action="medication_added",
        target_type="medication",
        target_id=med.id,
        updated_values={
            "name": med.name,
            "dosage": med.dosage,
            "frequency": med.frequency,
            "quantity_available": med.quantity_available,
        },
        details={"patient_name": patient.full_name, "actor_name": current_user.full_name},
    )
    notify_care_team_event(
        db,
        patient_id=target_patient,
        actor=current_user,
        title="Medication list updated",
        patient_message=f"{current_user.full_name} added a medication to your care schedule.",
        caregiver_message=f"{patient.full_name}'s medication list was updated.",
        medication_id=med.id,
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
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")

    assert_patient_permission(db, current_user, med.patient_id, "edit_medications")
    is_caregiver = current_user.id != med.patient_id

    data = payload.model_dump(exclude_unset=True, exclude={"times", "days_of_week", "timezone"})
    if is_caregiver:
        if "dosage" in data and (data["dosage"] or "").strip() != (med.dosage or "").strip():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Caregivers cannot independently alter a prescribed dosage. Upload a verified prescription or ask the patient.",
            )
        if "dose_quantity" in data and float(data["dose_quantity"]) != float(med.dose_quantity):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Caregivers cannot independently alter a prescribed dose quantity. Ask the patient to confirm changes.",
            )
        if payload.times is not None:
            assert_patient_permission(db, current_user, med.patient_id, "create_schedules")

    prev_vals = {
        "name": med.name,
        "dosage": med.dosage,
        "dose_quantity": med.dose_quantity,
        "frequency": med.frequency,
        "food_instructions": med.food_instructions,
        "is_active": med.is_active,
        "notes": med.notes,
    }
    for field, value in data.items():
        setattr(med, field, value)

    if med.end_date and med.end_date < med.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be after the start date")

    patient = db.get(Profile, med.patient_id)
    tz = payload.timezone or (patient.timezone if patient else None) or "UTC"
    if payload.times is not None:
        sync_medication_schedules(
            db,
            med=med,
            times=payload.times,
            days_of_week=payload.days_of_week or [0, 1, 2, 3, 4, 5, 6],
            timezone_str=tz,
            created_by=current_user.id,
        )
    else:
        if any(k in data for k in ("dosage", "dose_quantity", "frequency", "food_instructions", "unit")):
            record_schedule_version(db, med, tz=tz)
        sync_inventory_and_prediction(db, med, tz=tz)

    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=med.patient_id,
        action="medication_updated",
        target_type="medication",
        target_id=med.id,
        previous_values=prev_vals,
        updated_values=data | ({"times": payload.times} if payload.times is not None else {}),
    )
    notify_care_team_event(
        db,
        patient_id=med.patient_id,
        actor=current_user,
        title="Medication schedule updated",
        patient_message=f"{current_user.full_name} updated a medication record in your care plan.",
        caregiver_message=f"{patient.full_name if patient else 'A patient'}'s medication schedule was updated.",
        medication_id=med.id,
    )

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
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    if current_user.id != med.patient_id:
        link = assert_patient_permission(db, current_user, med.patient_id, "view_medications")
        from app.core.permissions import has_permission
        if not (has_permission(link, "edit_medications") or has_permission(link, "add_medications")):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing permission to upload medicine photo.")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Choose an image file")
    contents = await file.read()
    if len(contents) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image must be under 10 MB")

    ext = Path(file.filename or "image.jpg").suffix.lower() or ".jpg"
    rel_path = f"{med.patient_id}/medicines/{uuid.uuid4()}{ext}"
    save_upload(rel_path, contents, file.content_type or "image/jpeg")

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
    data = read_upload(file_path)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    media_type = mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    return Response(content=data, media_type=media_type)

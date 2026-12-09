from datetime import datetime, timezone
from pathlib import Path
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.permissions import has_permission
from app.core.security import get_current_user, require_roles
from app.models.enhancements import PrescriptionVerification
from app.models.medication import Prescription
from app.models.user import Profile
from app.schemas.enhancements import PrescriptionVerificationSchema
from app.schemas.medication import (
    PrescriptionRecognizeRequest,
    PrescriptionSchema,
    PrescriptionUpdateRequest,
)
from app.services.medicine_service import (
    assert_can_read_patient,
    assert_patient_permission,
    notify_care_team_event,
    record_clinical_audit,
)
from app.services.ocr_service import recognize_prescription_bytes
from app.services.storage_service import delete_upload, read_upload, save_upload

router = APIRouter(prefix="/prescriptions", tags=["Prescriptions"])

ALLOWED_MIMES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
    "application/pdf",
}


@router.get("", response_model=list[PrescriptionSchema])
def list_prescriptions(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    rows = (
        db.query(Prescription)
        .filter(Prescription.patient_id == target_patient)
        .order_by(Prescription.uploaded_at.desc())
        .all()
    )
    return [PrescriptionSchema.model_validate(r) for r in rows]


@router.post("/upload", response_model=PrescriptionSchema, status_code=status.HTTP_201_CREATED)
async def upload_prescription(
    file: UploadFile = File(...),
    verification_status: str = Form(default="pending"),
    patient_id: Optional[str] = Form(default=None),
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_patient_permission(db, current_user, target_patient, "upload_prescriptions")
    patient = db.get(Profile, target_patient)
    if not patient or "patient" not in patient.role_names:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient account not found")

    mime = file.content_type or "application/octet-stream"
    if mime not in ALLOWED_MIMES and not mime.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a photo (JPG, PNG, WEBP) or a PDF.",
        )

    contents = await file.read()
    if len(contents) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"That file is larger than {settings.MAX_UPLOAD_MB} MB. Try a smaller photo or PDF.",
        )

    ext = Path(file.filename or "prescription").suffix.lower() or (".pdf" if mime == "application/pdf" else ".jpg")
    rel_path = f"{target_patient}/prescriptions/{uuid.uuid4()}{ext}"
    save_upload(rel_path, contents, mime)

    allowed_status = verification_status if verification_status in ("pending", "verified") else "pending"
    rx = Prescription(
        patient_id=target_patient,
        uploaded_by=current_user.id,
        verified_by=current_user.id if allowed_status == "verified" else None,
        file_path=rel_path,
        file_name=file.filename or f"prescription{ext}",
        mime_type=mime,
        verification_status=allowed_status,
        verified_at=datetime.now(timezone.utc) if allowed_status == "verified" else None,
    )
    db.add(rx)
    db.flush()
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=target_patient,
        action="prescription_uploaded",
        target_type="prescription",
        target_id=rx.id,
        updated_values={"file_name": rx.file_name, "verification_status": rx.verification_status},
    )
    notify_care_team_event(
        db,
        patient_id=target_patient,
        actor=current_user,
        title="Prescription uploaded",
        patient_message=f"{current_user.full_name} uploaded a prescription for your verification.",
        caregiver_message=f"A new prescription was uploaded for {patient.full_name}.",
    )
    db.commit()
    db.refresh(rx)
    return PrescriptionSchema.model_validate(rx)


@router.post("/recognize")
def recognize_prescription(
    payload: PrescriptionRecognizeRequest,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, payload.prescription_id)
    if not rx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    if current_user.id != rx.patient_id:
        link = assert_patient_permission(db, current_user, rx.patient_id, "view_medications")
        if not (has_permission(link, "scan_medicines") or has_permission(link, "upload_prescriptions")):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing permission to scan prescriptions for this patient.",
            )
    if not rx.file_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This prescription has no uploaded file.")

    file_bytes = read_upload(rx.file_path)
    if file_bytes is None:
        rx.verification_status = "failed"
        rx.error_message = "Uploaded prescription file could not be found in storage."
        db.commit()
        return {"ok": False, "error": rx.error_message}

    rx.verification_status = "processing"
    rx.error_message = None
    db.commit()

    try:
        extraction = recognize_prescription_bytes(file_bytes, rx.mime_type or "image/jpeg")

        if not extraction.get("is_prescription") or extraction.get("legibility") == "unreadable" or not extraction.get("medicines"):
            msg = (
                "This doesn't look like a prescription or medicine label. Try a clearer photo or add medicines manually."
                if not extraction.get("is_prescription")
                else "The text was too blurry or faint to read. Try taking a well-lit photo, or enter your medicines manually."
            )
            rx.verification_status = "failed"
            rx.extracted_text = extraction.get("raw_text") or None
            rx.extracted_data = extraction
            rx.error_message = msg
            db.commit()
            return {"ok": False, "error": msg, "prescription": PrescriptionSchema.model_validate(rx)}

        # Never auto-create active medications from uncertain OCR; always require review
        rx.verification_status = "needs_review"
        rx.extracted_text = extraction.get("raw_text") or ""
        rx.extracted_data = extraction
        rx.error_message = None
        db.add(
            PrescriptionVerification(
                prescription_id=rx.id,
                extracted_data=extraction,
                verification_status="needs_review",
            )
        )
        db.commit()
        db.refresh(rx)
        return {
            "ok": True,
            "extraction": extraction,
            "prescription": PrescriptionSchema.model_validate(rx),
        }
    except Exception as exc:
        rx.verification_status = "failed"
        rx.error_message = str(exc)
        db.commit()
        return {"ok": False, "error": rx.error_message}


@router.put("/{prescription_id}", response_model=PrescriptionSchema)
def update_prescription_status(
    prescription_id: str,
    payload: PrescriptionUpdateRequest,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, prescription_id)
    if not rx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    if current_user.id != rx.patient_id:
        link = assert_patient_permission(db, current_user, rx.patient_id, "view_medications")
        if not (has_permission(link, "scan_medicines") or has_permission(link, "upload_prescriptions")):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing permission to verify prescription.")
    prev_status = rx.verification_status
    rx.verification_status = payload.verification_status
    rx.verified_at = datetime.now(timezone.utc) if payload.verification_status == "verified" else None
    if payload.verification_status == "verified":
        rx.verified_by = current_user.id
    if payload.verification_status in ("needs_review", "verified", "rejected"):
        db.add(
            PrescriptionVerification(
                prescription_id=rx.id,
                extracted_data=rx.extracted_data,
                verification_status=payload.verification_status,
                verified_by=current_user.id if payload.verification_status == "verified" else None,
                verified_at=rx.verified_at,
            )
        )
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=rx.patient_id,
        action="prescription_status_updated",
        target_type="prescription",
        target_id=rx.id,
        previous_values={"verification_status": prev_status},
        updated_values={"verification_status": rx.verification_status},
    )
    db.commit()
    db.refresh(rx)
    return PrescriptionSchema.model_validate(rx)


@router.get("/{prescription_id}/verifications", response_model=list[PrescriptionVerificationSchema])
def list_prescription_verifications(
    prescription_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, prescription_id)
    if not rx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    assert_can_read_patient(db, current_user, rx.patient_id)
    rows = (
        db.query(PrescriptionVerification)
        .filter(PrescriptionVerification.prescription_id == prescription_id)
        .order_by(PrescriptionVerification.created_at.desc())
        .all()
    )
    return [PrescriptionVerificationSchema.model_validate(v) for v in rows]


@router.delete("/{prescription_id}")
def delete_prescription(
    prescription_id: str,
    current_user: Profile = Depends(require_roles("patient", "caregiver")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, prescription_id)
    if not rx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    if current_user.id != rx.patient_id:
        assert_patient_permission(db, current_user, rx.patient_id, "upload_prescriptions")
        if rx.uploaded_by != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the patient can delete prescriptions uploaded by others.",
            )
    if rx.file_path:
        delete_upload(rx.file_path)
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=rx.patient_id,
        action="prescription_deleted",
        target_type="prescription",
        target_id=rx.id,
        previous_values={"file_name": rx.file_name},
    )
    db.delete(rx)
    db.commit()
    return {"ok": True}

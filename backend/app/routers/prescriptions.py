from datetime import datetime, timezone
from pathlib import Path
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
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
from app.services.medicine_service import assert_can_read_patient
from app.services.ocr_service import recognize_prescription_bytes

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
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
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
    rel_path = f"{current_user.id}/prescriptions/{uuid.uuid4()}{ext}"
    dest = Path(settings.UPLOAD_DIR) / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(contents)

    allowed_status = verification_status if verification_status in ("pending", "verified") else "pending"
    rx = Prescription(
        patient_id=current_user.id,
        file_path=rel_path,
        file_name=file.filename or f"prescription{ext}",
        mime_type=mime,
        verification_status=allowed_status,
        verified_at=datetime.now(timezone.utc) if allowed_status == "verified" else None,
    )
    db.add(rx)
    db.commit()
    db.refresh(rx)
    return PrescriptionSchema.model_validate(rx)


@router.post("/recognize")
def recognize_prescription(
    payload: PrescriptionRecognizeRequest,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, payload.prescription_id)
    if not rx or rx.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    if not rx.file_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This prescription has no uploaded file.")

    target = (Path(settings.UPLOAD_DIR).resolve() / rx.file_path).resolve()
    if not target.exists():
        rx.verification_status = "failed"
        rx.error_message = "Uploaded prescription file could not be found on disk."
        db.commit()
        return {"ok": False, "error": rx.error_message}

    rx.verification_status = "processing"
    rx.error_message = None
    db.commit()

    try:
        file_bytes = target.read_bytes()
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
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, prescription_id)
    if not rx or rx.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    rx.verification_status = payload.verification_status
    rx.verified_at = datetime.now(timezone.utc) if payload.verification_status == "verified" else None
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
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rx = db.get(Prescription, prescription_id)
    if not rx or rx.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    if rx.file_path:
        target = Path(settings.UPLOAD_DIR).resolve() / rx.file_path
        if target.exists():
            target.unlink(missing_ok=True)
    db.delete(rx)
    db.commit()
    return {"ok": True}

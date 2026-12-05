from datetime import datetime, timedelta, timezone
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.audit import AuditLog
from app.models.enhancements import CaregiverPermission, PatientConsent
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.user import CaregiverAssignment, Profile
from app.schemas.caregiver import CaregiverAssignmentCreate, CaregiverAssignmentSchema
from app.schemas.enhancements import CaregiverPermissionSchema, PatientConsentSchema
from app.schemas.medication import DoseLogSchema, MedicationSchema, ScheduleSchema
from app.services.caregiver_ai_service import ask_caregiver_assistant, build_caregiver_daily_summary
from app.services.medicine_service import assert_can_read_patient
from app.services.notification_service import dispatch_notification

router = APIRouter(prefix="/caregivers", tags=["Caregivers"])


def _build_overview(db: Session, caregiver_id: str, days: int = 14) -> dict:
    assignments = (
        db.query(CaregiverAssignment)
        .filter(CaregiverAssignment.caregiver_id == caregiver_id, CaregiverAssignment.status == "active")
        .order_by(CaregiverAssignment.assigned_at)
        .all()
    )
    patient_ids = [a.patient_id for a in assignments]
    if not patient_ids:
        return {"assignments": [], "medications": [], "schedules": [], "dose_logs": []}

    since = datetime.now(timezone.utc) - timedelta(days=days)
    meds = db.query(Medication).filter(Medication.patient_id.in_(patient_ids)).all()
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id.in_(patient_ids)).all()
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id.in_(patient_ids), DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .limit(5000)
        .all()
    )

    return {
        "assignments": [CaregiverAssignmentSchema.model_validate(a) for a in assignments],
        "medications": [MedicationSchema.model_validate(m) for m in meds],
        "schedules": [ScheduleSchema.model_validate(s) for s in scheds],
        "dose_logs": [DoseLogSchema.model_validate(l) for l in logs],
    }


@router.get("/dashboard")
def get_caregiver_dashboard(
    days: int = 14,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    return _build_overview(db, current_user.id, days=days)


@router.get("/summary")
def get_caregiver_summary(
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    return build_caregiver_daily_summary(db, current_user.id)


class CaregiverAssistantQuery(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


@router.post("/assistant")
def caregiver_assistant_chat(
    payload: CaregiverAssistantQuery,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    return ask_caregiver_assistant(db, current_user.id, payload.question)


@router.get("/permissions")
def list_caregiver_permissions(
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    perms = (
        db.query(CaregiverPermission)
        .filter(CaregiverPermission.caregiver_id == current_user.id, CaregiverPermission.revoked_at.is_(None))
        .all()
    )
    consents = (
        db.query(PatientConsent)
        .filter(PatientConsent.caregiver_id == current_user.id)
        .order_by(PatientConsent.created_at.desc())
        .all()
    )
    return {
        "permissions": [CaregiverPermissionSchema.model_validate(p) for p in perms],
        "consents": [PatientConsentSchema.model_validate(c) for c in consents],
    }


@router.get("/patients")
def list_caregiver_patients(
    days: int = 14,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    return _build_overview(db, current_user.id, days=days)


@router.get("/patients/{patient_id}")
def get_caregiver_patient_detail(
    patient_id: str,
    days: int = 35,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    assert_can_read_patient(db, current_user, patient_id)
    assignment = (
        db.query(CaregiverAssignment)
        .filter(
            CaregiverAssignment.caregiver_id == current_user.id,
            CaregiverAssignment.patient_id == patient_id,
            CaregiverAssignment.status == "active",
        )
        .first()
    )
    since = datetime.now(timezone.utc) - timedelta(days=days)
    meds = db.query(Medication).filter(Medication.patient_id == patient_id).order_by(Medication.name).all()
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient_id).order_by(MedicationSchedule.time_of_day).all()
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == patient_id, DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .all()
    )
    return {
        "assignment": CaregiverAssignmentSchema.model_validate(assignment),
        "medications": [MedicationSchema.model_validate(m) for m in meds],
        "schedules": [ScheduleSchema.model_validate(s) for s in scheds],
        "dose_logs": [DoseLogSchema.model_validate(l) for l in logs],
    }


@router.post("/assignments", response_model=CaregiverAssignmentSchema, status_code=status.HTTP_201_CREATED)
def create_assignment(
    payload: CaregiverAssignmentCreate,
    current_user: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if payload.caregiver_id == payload.patient_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Caregiver and patient must be different users.")

    cg = db.get(Profile, payload.caregiver_id)
    pt = db.get(Profile, payload.patient_id)
    if not cg or "caregiver" not in cg.role_names:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The selected user is not a caregiver")
    if not pt or "patient" not in pt.role_names:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The selected user is not a patient")

    existing = (
        db.query(CaregiverAssignment)
        .filter(CaregiverAssignment.caregiver_id == payload.caregiver_id, CaregiverAssignment.patient_id == payload.patient_id)
        .first()
    )
    now = datetime.now(timezone.utc)
    already_active = False

    if existing:
        already_active = existing.status == "active"
        existing.status = "active"
        existing.removed_at = None
        existing.assigned_at = now if not already_active else existing.assigned_at
        existing.can_manage_stock = payload.can_manage_stock
        if payload.relationship is not None:
            existing.relationship_label = payload.relationship.strip() or existing.relationship_label
        row = existing
    else:
        row = CaregiverAssignment(
            caregiver_id=payload.caregiver_id,
            patient_id=payload.patient_id,
            status="active",
            can_manage_stock=payload.can_manage_stock,
            relationship_label=payload.relationship.strip() if payload.relationship else None,
            assigned_by=current_user.id,
            assigned_at=now,
        )
        db.add(row)

    db.flush()
    if not already_active:
        db.add(
            AuditLog(
                actor_id=current_user.id,
                action="caregiver_assigned",
                target_type="assignment",
                target_id=row.id,
                details={"caregiver": cg.full_name, "patient": pt.full_name},
            )
        )
        dispatch_notification(
            db,
            user_id=cg.id,
            title="New patient assigned",
            message=f"{pt.full_name} has been assigned to your care.",
            notification_type="caregiver",
            related_patient_id=pt.id,
        )
        dispatch_notification(
            db,
            user_id=pt.id,
            title="Caregiver connected",
            message=f"{cg.full_name} can now follow your medication progress.",
            notification_type="caregiver",
            related_patient_id=pt.id,
        )

    db.commit()
    db.refresh(row)
    return CaregiverAssignmentSchema.model_validate(row)


@router.delete("/assignments/{assignment_id}")
def delete_assignment(
    assignment_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(CaregiverAssignment, assignment_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")

    is_admin = "admin" in current_user.role_names
    is_owner_patient = row.patient_id == current_user.id
    if not is_admin and not is_owner_patient:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to remove this assignment")

    if row.status != "removed":
        row.status = "removed"
        row.removed_at = datetime.now(timezone.utc)
        db.add(
            AuditLog(
                actor_id=current_user.id,
                action="caregiver_unassigned",
                target_type="assignment",
                target_id=row.id,
                details={
                    "caregiver": row.caregiver.full_name if row.caregiver else "",
                    "patient": row.patient.full_name if row.patient else "",
                },
            )
        )
        db.commit()
    return {"ok": True}

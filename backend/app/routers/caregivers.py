from datetime import datetime, timedelta, timezone
from uuid import UUID
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.permissions import has_permission
from app.core.security import get_current_user, require_roles
from app.models.audit import AuditLog
from app.models.enhancements import CaregiverPermission, PatientConsent
from app.models.medication import DoseLog, Medication, MedicationSchedule, Prescription
from app.models.user import CaregiverAssignment, CaregiverInvitation, Profile
from app.services.chat_history import history_path, save_turn
from app.schemas.enhancements import PreviousQuestions
from app.schemas.caregiver import (
    AcceptPatientInviteRequest,
    AssignPatientByEmailRequest,
    CaregiverAssignmentCreate,
    CaregiverAssignmentSchema,
    PatientInviteRequest,
)
from app.schemas.enhancements import CaregiverPermissionSchema, PatientConsentSchema
from app.schemas.medication import DoseLogSchema, MedicationSchema, PrescriptionSchema, ScheduleSchema
from app.services.caregiver_ai_service import ask_caregiver_assistant, build_caregiver_daily_summary
from app.services.invitation_service import (
    accept_invitation,
    activate_caregiver_assignment,
    create_invitation,
    preview_invitation_by_token,
    sync_caregiver_permission_rows,
)
from app.services.medicine_service import assert_patient_permission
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
    chat_id: UUID | None = None
    previous_questions: PreviousQuestions = Field(default_factory=list, max_length=3)
    question: str = Field(min_length=1, max_length=1000)


@router.post("/assistant")
def caregiver_assistant_chat(
    payload: CaregiverAssistantQuery,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    path = history_path(db, current_user, "caregiver")
    result = ask_caregiver_assistant(db, current_user.id, payload.question, payload.previous_questions)
    result["chat_saved"] = save_turn(db, current_user, path, payload.chat_id, payload.question, result, "en")
    return result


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
    assignment = assert_patient_permission(db, current_user, patient_id, "view_medications")
    since = datetime.now(timezone.utc) - timedelta(days=days)
    meds = db.query(Medication).filter(Medication.patient_id == patient_id).order_by(Medication.name).all()
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient_id).order_by(MedicationSchedule.time_of_day).all()
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == patient_id, DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .all()
        if has_permission(assignment, "view_history") or has_permission(assignment, "view_analytics")
        else []
    )
    rxs = (
        db.query(Prescription)
        .filter(Prescription.patient_id == patient_id)
        .order_by(Prescription.uploaded_at.desc())
        .all()
    )
    return {
        "assignment": CaregiverAssignmentSchema.model_validate(assignment),
        "medications": [MedicationSchema.model_validate(m) for m in meds],
        "schedules": [ScheduleSchema.model_validate(s) for s in scheds],
        "dose_logs": [DoseLogSchema.model_validate(l) for l in logs],
        "prescriptions": [PrescriptionSchema.model_validate(r) for r in rxs],
    }


@router.post("/patients/assign-by-email", response_model=CaregiverAssignmentSchema, status_code=status.HTTP_201_CREATED)
def assign_patient_by_email(
    payload: AssignPatientByEmailRequest,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Direct patient assignment is disabled for privacy. Send an invitation and wait for explicit patient acceptance.",
    )


@router.post("/patients/invite")
def invite_patient_by_email(
    payload: PatientInviteRequest,
    current_user: Profile = Depends(require_roles("caregiver")),
    db: Session = Depends(get_db),
):
    resp = create_invitation(
        db,
        inviter=current_user,
        direction="caregiver_to_patient",
        invitee_name=None,
        invitee_email=str(payload.patient_email) if payload.patient_email else None,
        invitee_phone=payload.patient_phone,
        relationship=payload.relationship,
        requested_permissions=payload.permissions,
        can_manage_stock=payload.can_manage_stock,
        message=payload.message,
    )
    return resp.model_dump() | {"patient_email": resp.invitation.invitee_email, "patient_phone": resp.invitation.invitee_phone}


@router.get("/invite-preview")
def preview_patient_invite(
    token: str = Query(..., min_length=10),
    db: Session = Depends(get_db),
):
    return preview_invitation_by_token(db, token)


@router.post("/accept-invite")
def accept_patient_invite(
    payload: AcceptPatientInviteRequest,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    inv, row = accept_invitation(db, current_user, raw_token=payload.token)
    return {"ok": True, "assignment": CaregiverAssignmentSchema.model_validate(row), "invitation_id": inv.id}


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

    row = activate_caregiver_assignment(
        db,
        caregiver=cg,
        patient=pt,
        actor=current_user,
        relationship=payload.relationship,
        can_manage_stock=payload.can_manage_stock,
        permissions=payload.permissions,
        audit_action="caregiver_assigned",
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
        now = datetime.now(timezone.utc)
        row.status = "removed"
        row.removed_at = now
        row.revoked_at = now
        sync_caregiver_permission_rows(db, caregiver_id=row.caregiver_id, patient_id=row.patient_id, permissions=[])
        db.add(
            AuditLog(
                actor_id=current_user.id,
                patient_id=row.patient_id,
                action="caregiver_unassigned",
                target_type="assignment",
                target_id=row.id,
                source="patient" if is_owner_patient else "admin",
                details={
                    "caregiver": row.caregiver.full_name if row.caregiver else "",
                    "patient": row.patient.full_name if row.patient else "",
                },
            )
        )
        dispatch_notification(
            db,
            user_id=row.caregiver_id,
            title="Caregiver access revoked",
            message=f"Access to {row.patient.full_name if row.patient else 'a patient'} has been revoked.",
            notification_type="caregiver",
            related_patient_id=row.patient_id,
        )
        db.commit()
    return {"ok": True}

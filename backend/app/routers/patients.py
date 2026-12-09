from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import effective_permissions, normalize_permissions
from app.core.security import get_current_user, require_roles
from app.models.audit import AuditLog
from app.models.enhancements import CaregiverPermission, PatientConsent
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.user import CaregiverAssignment, Profile
from app.schemas.auth import ProfileSchema, ProfileUpdateRequest
from app.schemas.caregiver import CaregiverAssignmentSchema, CaregiverAssignmentUpdate
from app.schemas.enhancements import (
    PatientConsentCreate,
    PatientConsentSchema,
    PatientPreferencesSchema,
    PatientPreferencesUpdate,
)
from app.schemas.medication import DoseLogSchema, MedicationSchema, ScheduleSchema
from app.services.analytics_service import summarize_adherence
from app.services.invitation_service import sync_caregiver_permission_rows
from app.services.medicine_service import assert_patient_permission
from app.services.notification_service import dispatch_notification
from app.services.preference_service import get_or_create_patient_preferences
from app.services.refill_service import sync_inventory_and_prediction
from app.utils.time_utils import ymd_in_tz

router = APIRouter(prefix="/patients", tags=["Patients"])


@router.get("/profile", response_model=ProfileSchema)
def get_patient_profile(current_user: Profile = Depends(require_roles("patient"))):
    return ProfileSchema.model_validate(current_user)


@router.put("/profile", response_model=ProfileSchema)
def update_patient_profile(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    if payload.date_of_birth is not None:
        current_user.date_of_birth = payload.date_of_birth
    if payload.timezone is not None and not current_user.is_demo:
        current_user.timezone = payload.timezone
        db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == current_user.id).update(
            {"timezone": payload.timezone}
        )
    db.commit()
    db.refresh(current_user)
    return ProfileSchema.model_validate(current_user)


@router.get("/dashboard")
def get_patient_dashboard(
    days: int = 35,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    tz = current_user.timezone or "UTC"
    now = datetime.now(timezone.utc)
    today = ymd_in_tz(now, tz)
    since = now - timedelta(days=days)

    meds = db.query(Medication).filter(Medication.patient_id == current_user.id).order_by(Medication.name).all()
    schedules = (
        db.query(MedicationSchedule)
        .filter(MedicationSchedule.patient_id == current_user.id)
        .order_by(MedicationSchedule.time_of_day)
        .all()
    )
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == current_user.id, DoseLog.scheduled_for >= since)
        .order_by(DoseLog.scheduled_for.desc())
        .all()
    )

    week_start = now - timedelta(days=7)
    week_logs = [
        l for l in logs
        if (l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)) >= week_start
    ]
    refills = [sync_inventory_and_prediction(db, m, tz=tz) | {"medication_id": m.id} for m in meds if m.is_active]
    pref = get_or_create_patient_preferences(db, current_user.id)
    db.commit()

    return {
        "today": today,
        "timezone": tz,
        "preferences": PatientPreferencesSchema.model_validate(pref),
        "medications": [MedicationSchema.model_validate(m) for m in meds],
        "schedules": [ScheduleSchema.model_validate(s) for s in schedules],
        "dose_logs": [DoseLogSchema.model_validate(l) for l in logs],
        "week_adherence": summarize_adherence(week_logs, now),
        "refills": refills,
    }


@router.get("/preferences", response_model=PatientPreferencesSchema)
def get_patient_preferences(
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    pref = get_or_create_patient_preferences(db, current_user.id)
    db.commit()
    db.refresh(pref)
    return PatientPreferencesSchema.model_validate(pref)


@router.put("/preferences", response_model=PatientPreferencesSchema)
def update_patient_preferences(
    payload: PatientPreferencesUpdate,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    pref = get_or_create_patient_preferences(db, current_user.id)
    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(pref, key, value)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            action="patient_preferences_updated",
            target_type="patient_preferences",
            target_id=current_user.id,
            details=data,
        )
    )
    db.commit()
    db.refresh(pref)
    return PatientPreferencesSchema.model_validate(pref)


@router.get("/caregivers", response_model=list[CaregiverAssignmentSchema])
def list_my_caregivers(
    include_removed: bool = Query(default=False),
    patient_id: str | None = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    if target_patient != current_user.id:
        assert_patient_permission(db, current_user, target_patient, "manage_caregivers")

    q = db.query(CaregiverAssignment).filter(CaregiverAssignment.patient_id == target_patient)
    if not include_removed:
        q = q.filter(CaregiverAssignment.status == "active")
    rows = q.order_by(CaregiverAssignment.assigned_at.desc()).all()

    activity_rows = (
        db.query(AuditLog.actor_id, func.max(AuditLog.created_at))
        .filter(AuditLog.patient_id == target_patient)
        .group_by(AuditLog.actor_id)
        .all()
    )
    last_by_actor = {actor_id: ts for actor_id, ts in activity_rows if actor_id}
    result = []
    for r in rows:
        item = CaregiverAssignmentSchema.model_validate(r)
        item.last_activity = last_by_actor.get(r.caregiver_id)
        result.append(item)
    return result


def _apply_caregiver_assignment_update(
    db: Session,
    *,
    row: CaregiverAssignment,
    payload: CaregiverAssignmentUpdate,
    actor: Profile,
) -> CaregiverAssignment:
    now = datetime.now(timezone.utc)
    prev_perms = effective_permissions(row)
    prev_state = {
        "status": row.status,
        "can_manage_stock": row.can_manage_stock,
        "permissions": prev_perms,
        "relationship": row.relationship_label,
    }

    if payload.relationship is not None:
        row.relationship_label = payload.relationship.strip() or None

    if payload.permissions is not None or payload.can_manage_stock is not None:
        base_perms = payload.permissions if payload.permissions is not None else prev_perms
        resolved_perms = normalize_permissions(base_perms, can_manage_stock=payload.can_manage_stock)
        row.permissions = resolved_perms
        row.can_manage_stock = "manage_refills" in resolved_perms
        sync_caregiver_permission_rows(
            db,
            caregiver_id=row.caregiver_id,
            patient_id=row.patient_id,
            permissions=resolved_perms if row.status == "active" else [],
        )
        db.add(
            AuditLog(
                actor_id=actor.id,
                patient_id=row.patient_id,
                action="caregiver_permissions_updated",
                target_type="assignment",
                target_id=row.id,
                source="patient" if actor.id == row.patient_id else "caregiver",
                previous_values=prev_state,
                updated_values={"permissions": resolved_perms, "can_manage_stock": row.can_manage_stock},
                details={
                    "caregiver": row.caregiver.full_name if row.caregiver else "",
                    "patient": row.patient.full_name if row.patient else "",
                },
            )
        )

    if payload.status == "removed" and row.status == "active":
        row.status = "removed"
        row.removed_at = now
        row.revoked_at = now
        sync_caregiver_permission_rows(db, caregiver_id=row.caregiver_id, patient_id=row.patient_id, permissions=[])
        db.add(
            AuditLog(
                actor_id=actor.id,
                patient_id=row.patient_id,
                action="caregiver_unassigned",
                target_type="assignment",
                target_id=row.id,
                source="patient" if actor.id == row.patient_id else "caregiver",
                previous_values=prev_state,
                updated_values={"status": "removed"},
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
            message=f"{row.patient.full_name if row.patient else 'A patient'} removed your caregiver access.",
            notification_type="caregiver",
            related_patient_id=row.patient_id,
        )

    db.commit()
    db.refresh(row)
    return row


@router.put("/caregivers/{assignment_id}", response_model=CaregiverAssignmentSchema)
@router.patch("/caregivers/{assignment_id}/permissions", response_model=CaregiverAssignmentSchema)
def update_my_caregiver_assignment(
    assignment_id: str,
    payload: CaregiverAssignmentUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(CaregiverAssignment, assignment_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caregiver assignment not found")

    if row.patient_id != current_user.id:
        assert_patient_permission(db, current_user, row.patient_id, "manage_caregivers")
        if row.caregiver_id == current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Caregivers cannot modify their own permissions or assignment.",
            )

    updated = _apply_caregiver_assignment_update(db, row=row, payload=payload, actor=current_user)
    return CaregiverAssignmentSchema.model_validate(updated)


@router.get("/consents", response_model=list[PatientConsentSchema])
def list_patient_consents(
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PatientConsent)
        .filter(PatientConsent.patient_id == current_user.id)
        .order_by(PatientConsent.created_at.desc())
        .all()
    )
    return [PatientConsentSchema.model_validate(r) for r in rows]


@router.post("/consents", response_model=PatientConsentSchema)
def set_patient_consent(
    payload: PatientConsentCreate,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    consent = PatientConsent(
        patient_id=current_user.id,
        caregiver_id=payload.caregiver_id,
        consent_type=payload.consent_type,
        status=payload.status,
    )
    db.add(consent)

    if payload.status == "granted":
        existing_perm = (
            db.query(CaregiverPermission)
            .filter(
                CaregiverPermission.patient_id == current_user.id,
                CaregiverPermission.caregiver_id == payload.caregiver_id,
                CaregiverPermission.permission_type == payload.consent_type,
                CaregiverPermission.revoked_at.is_(None),
            )
            .first()
        )
        if not existing_perm:
            db.add(
                CaregiverPermission(
                    caregiver_id=payload.caregiver_id,
                    patient_id=current_user.id,
                    permission_type=payload.consent_type,
                    granted_at=now,
                )
            )
    else:
        db.query(CaregiverPermission).filter(
            CaregiverPermission.patient_id == current_user.id,
            CaregiverPermission.caregiver_id == payload.caregiver_id,
            CaregiverPermission.permission_type == payload.consent_type,
            CaregiverPermission.revoked_at.is_(None),
        ).update({"revoked_at": now})

    db.add(
        AuditLog(
            actor_id=current_user.id,
            action="patient_consent_updated",
            target_type="consent",
            target_id=payload.caregiver_id,
            details={"consent_type": payload.consent_type, "status": payload.status},
        )
    )
    db.commit()
    db.refresh(consent)
    return PatientConsentSchema.model_validate(consent)

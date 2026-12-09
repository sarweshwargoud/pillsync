from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.permissions import has_permission
from app.models.audit import AuditLog
from app.models.enhancements import InventoryTransaction, MedicationScheduleVersion
from app.models.medication import DoseLog, Medication, MedicationSchedule, StockAdjustment
from app.models.user import CaregiverAssignment, Profile
from app.services.notification_service import dispatch_notification
from app.services.refill_service import sync_inventory_and_prediction


def get_accessible_patient_ids(db: Session, user: Profile) -> list[str]:
    roles = set(user.role_names)
    ids = []
    if "patient" in roles:
        ids.append(user.id)
    if "caregiver" in roles:
        rows = (
            db.query(CaregiverAssignment.patient_id)
            .filter(CaregiverAssignment.caregiver_id == user.id, CaregiverAssignment.status == "active")
            .all()
        )
        ids.extend([r[0] for r in rows])
    return list(dict.fromkeys(ids))


def get_active_assignment(db: Session, caregiver_id: str, patient_id: str) -> Optional[CaregiverAssignment]:
    return (
        db.query(CaregiverAssignment)
        .filter(
            CaregiverAssignment.caregiver_id == caregiver_id,
            CaregiverAssignment.patient_id == patient_id,
            CaregiverAssignment.status == "active",
        )
        .first()
    )


def assert_patient_permission(
    db: Session,
    user: Profile,
    patient_id: str,
    permission: str = "view_medications",
) -> Optional[CaregiverAssignment]:
    """Validate that user is either the owner patient or an actively assigned caregiver with the permission."""
    if user.id == patient_id and "patient" in user.role_names:
        return None
    if "caregiver" in user.role_names:
        link = get_active_assignment(db, user.id, patient_id)
        if not link:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have an active assignment for this patient.",
            )
        if not has_permission(link, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not have the '{permission}' permission for this patient.",
            )
        return link
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this patient's records.")


def assert_can_read_patient(db: Session, user: Profile, patient_id: str) -> None:
    assert_patient_permission(db, user, patient_id, "view_medications")


def assert_can_manage_stock(db: Session, user: Profile, patient_id: str) -> None:
    assert_patient_permission(db, user, patient_id, "manage_refills")


def record_clinical_audit(
    db: Session,
    *,
    actor: Profile,
    patient_id: str,
    action: str,
    target_type: str,
    target_id: Optional[str],
    previous_values: Optional[dict] = None,
    updated_values: Optional[dict] = None,
    details: Optional[dict] = None,
) -> AuditLog:
    source = "patient" if actor.id == patient_id else ("caregiver" if "caregiver" in actor.role_names else "admin")
    entry = AuditLog(
        actor_id=actor.id,
        patient_id=patient_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        source=source,
        previous_values=previous_values,
        updated_values=updated_values,
        details=details or {},
    )
    db.add(entry)
    return entry


def notify_care_team_event(
    db: Session,
    *,
    patient_id: str,
    actor: Profile,
    title: str,
    patient_message: str,
    caregiver_message: str,
    medication_id: Optional[str] = None,
    notification_type: str = "caregiver",
) -> None:
    """Send privacy-safe activity notifications between patient and permitted caregivers."""
    if actor.id != patient_id:
        dispatch_notification(
            db,
            user_id=patient_id,
            title=title,
            message=patient_message,
            notification_type=notification_type,
            related_patient_id=patient_id,
            related_medication_id=medication_id,
        )

    assignments = (
        db.query(CaregiverAssignment)
        .filter(
            CaregiverAssignment.patient_id == patient_id,
            CaregiverAssignment.status == "active",
        )
        .all()
    )
    for link in assignments:
        if link.caregiver_id == actor.id:
            continue
        if has_permission(link, "receive_notifications"):
            dispatch_notification(
                db,
                user_id=link.caregiver_id,
                title=title,
                message=caregiver_message,
                notification_type=notification_type,
                related_patient_id=patient_id,
                related_medication_id=medication_id,
            )


def apply_stock_adjustment(
    db: Session,
    *,
    med: Medication,
    actor_id: Optional[str],
    change_amount: float,
    reason: str,
    note: Optional[str] = None,
    tz: str = "UTC",
) -> StockAdjustment:
    if change_amount == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Change amount must be non-zero.")
    adj = StockAdjustment(
        medication_id=med.id,
        patient_id=med.patient_id,
        change_amount=change_amount,
        reason=reason,
        note=note,
        created_by=actor_id,
    )
    db.add(adj)

    new_qty = max(0.0, float(med.quantity_available) + float(change_amount))
    med.quantity_available = new_qty
    if reason in ("initial", "refill"):
        med.initial_quantity = new_qty

    tx_type = reason
    if reason == "refill" and note and "purchase" in note.lower():
        tx_type = "purchase"
    db.add(
        InventoryTransaction(
            medication_id=med.id,
            transaction_type=tx_type,
            quantity=float(change_amount),
            note=note,
        )
    )
    db.flush()

    last_refill = datetime.now(timezone.utc) if reason == "refill" else None
    sync_inventory_and_prediction(db, med, tz=tz, last_refill_at=last_refill)
    return adj


def record_dose_action(
    db: Session,
    *,
    med: Medication,
    schedule_id: Optional[str],
    scheduled_for: datetime,
    new_status: str,
    snooze_minutes: int = 15,
    source: str = "patient",
    tz: str = "UTC",
    prevent_duplicate: bool = False,
) -> DoseLog:
    now = datetime.now(timezone.utc)
    sched_utc = scheduled_for if scheduled_for.tzinfo else scheduled_for.replace(tzinfo=timezone.utc)

    if new_status in ("taken", "missed") and sched_utc > now + timedelta(hours=3):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This dose is not due yet")

    existing = (
        db.query(DoseLog)
        .filter(DoseLog.medication_id == med.id, DoseLog.scheduled_for == sched_utc)
        .first()
    )

    if existing and prevent_duplicate and existing.status == new_status and new_status in ("taken", "missed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate dose prevented: {med.name} at this scheduled time is already recorded as {existing.status}.",
        )

    if existing:
        old_status = existing.status
        old_consumed = float(existing.quantity_consumed or 0)
        log = existing
        log.status = new_status
        log.source = source
        if schedule_id:
            log.schedule_id = schedule_id
    else:
        old_status = None
        old_consumed = 0.0
        log = DoseLog(
            medication_id=med.id,
            schedule_id=schedule_id,
            patient_id=med.patient_id,
            scheduled_for=sched_utc,
            status=new_status,
            source=source,
        )
        db.add(log)

    if new_status == "taken":
        if old_status != "taken":
            log.actual_time = now
            log.quantity_consumed = float(med.dose_quantity)
            log.snoozed_until = None
            med.quantity_available = max(0.0, float(med.quantity_available) - float(med.dose_quantity))
            db.add(
                InventoryTransaction(
                    medication_id=med.id,
                    transaction_type="consumption",
                    quantity=-float(med.dose_quantity),
                    note=f"Dose taken ({sched_utc.isoformat()})",
                )
            )
    else:
        if old_status == "taken":
            med.quantity_available = float(med.quantity_available) + old_consumed
            db.add(
                InventoryTransaction(
                    medication_id=med.id,
                    transaction_type="manual_adjustment",
                    quantity=float(old_consumed),
                    note=f"Reverted dose ({sched_utc.isoformat()})",
                )
            )
        log.quantity_consumed = 0.0
        log.actual_time = None
        if new_status == "snoozed":
            log.snoozed_until = now + timedelta(minutes=snooze_minutes)
        else:
            log.snoozed_until = None

    db.flush()
    sync_inventory_and_prediction(db, med, tz=tz)
    return log


def record_schedule_version(db: Session, med: Medication, tz: str = "UTC") -> MedicationScheduleVersion:
    """Close previous active schedule version and store an immutable snapshot for history safety."""
    now = datetime.now(timezone.utc)
    open_versions = (
        db.query(MedicationScheduleVersion)
        .filter(
            MedicationScheduleVersion.medication_id == med.id,
            MedicationScheduleVersion.effective_until.is_(None),
        )
        .all()
    )
    for v in open_versions:
        v.effective_until = now

    active_scheds = (
        db.query(MedicationSchedule)
        .filter(MedicationSchedule.medication_id == med.id, MedicationSchedule.is_active.is_(True))
        .order_by(MedicationSchedule.time_of_day)
        .all()
    )
    snapshot = {
        "dosage": med.dosage,
        "dose_quantity": float(med.dose_quantity),
        "unit": med.unit,
        "frequency": med.frequency,
        "food_instructions": med.food_instructions,
        "timezone": tz,
        "times": [s.time_of_day[:5] for s in active_scheds],
        "days_of_week": active_scheds[0].days_of_week if active_scheds else [],
    }
    ver = MedicationScheduleVersion(
        medication_id=med.id,
        schedule_data=snapshot,
        effective_from=now,
        effective_until=None,
    )
    db.add(ver)
    db.flush()
    return ver


def sync_medication_schedules(
    db: Session,
    *,
    med: Medication,
    times: list[str],
    days_of_week: list[int],
    timezone_str: str,
    created_by: Optional[str] = None,
) -> None:
    desired = sorted({t[:5] for t in times if t}) if med.frequency != "as_needed" else []
    existing = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id).all()
    by_time = {s.time_of_day[:5]: s for s in existing}

    for s in existing:
        if s.time_of_day[:5] not in desired:
            db.delete(s)
        else:
            s.days_of_week = days_of_week
            s.timezone = timezone_str
            s.is_active = True

    for hhmm in desired:
        if hhmm not in by_time:
            db.add(
                MedicationSchedule(
                    medication_id=med.id,
                    patient_id=med.patient_id,
                    time_of_day=f"{hhmm}:00",
                    days_of_week=days_of_week,
                    timezone=timezone_str,
                    is_active=True,
                    created_by=created_by,
                )
            )
    db.flush()
    record_schedule_version(db, med, tz=timezone_str)
    sync_inventory_and_prediction(db, med, tz=timezone_str)

from datetime import datetime, timedelta, timezone
import math
from sqlalchemy.orm import Session

from app.models.enhancements import PatientConsent, PatientPreference
from app.models.medication import DoseLog, Medication, MedicationSchedule
from app.models.notification import NotificationPreference, SystemSettings
from app.models.user import CaregiverAssignment, Profile
from app.services.notification_service import dispatch_notification
from app.services.refill_service import scheduled_doses_per_day
from app.utils.time_utils import dow_js, local_date_in_tz, safe_zoneinfo, zoned_to_utc


def _is_in_quiet_hours(patient_pref: PatientPreference | None, ref_now: datetime, tz_name: str) -> bool:
    if not patient_pref or not patient_pref.quiet_hours_start or not patient_pref.quiet_hours_end:
        return False
    local_hhmm = ref_now.astimezone(safe_zoneinfo(tz_name)).strftime("%H:%M")
    start = patient_pref.quiet_hours_start
    end = patient_pref.quiet_hours_end
    if start <= end:
        return start <= local_hhmm < end
    return local_hhmm >= start or local_hhmm < end


def process_medication_reminders(db: Session, now: datetime | None = None) -> dict:
    """Process due reminders, snoozed reminders, missed doses, low stock alerts, and expiry alerts."""
    ref_now = now or datetime.now(timezone.utc)
    settings_row = db.query(SystemSettings).filter(SystemSettings.id == 1).first()
    if not settings_row:
        settings_row = SystemSettings(id=1)
        db.add(settings_row)
        db.flush()

    grace = timedelta(minutes=int(settings_row.missed_dose_grace_minutes or 60))
    window = timedelta(minutes=int(settings_row.reminder_window_minutes or 30))

    n_rem = 0
    n_missed = 0
    n_low = 0
    n_exp = 0

    rows = (
        db.query(MedicationSchedule, Medication, Profile)
        .join(Medication, Medication.id == MedicationSchedule.medication_id)
        .join(Profile, Profile.id == Medication.patient_id)
        .filter(
            MedicationSchedule.is_active.is_(True),
            Medication.is_active.is_(True),
            Profile.is_active.is_(True),
        )
        .all()
    )

    for sched, med, patient in rows:
        tz_name = sched.timezone or patient.timezone or "UTC"
        today_local = local_date_in_tz(ref_now, tz_name)
        days_list = sched.days_of_week or []

        for day_offset in (-1, 0):
            local_d = today_local + timedelta(days=day_offset)
            if dow_js(local_d) not in days_list:
                continue
            if local_d < med.start_date:
                continue
            if med.end_date is not None and local_d > med.end_date:
                continue

            due_at = zoned_to_utc(local_d, sched.time_of_day, tz_name)
            if due_at > ref_now or due_at <= ref_now - timedelta(hours=36):
                continue

            log = (
                db.query(DoseLog)
                .filter(DoseLog.medication_id == med.id, DoseLog.scheduled_for == due_at)
                .first()
            )
            when_str = due_at.astimezone(safe_zoneinfo(tz_name)).strftime("%I:%M %p").lstrip("0")
            epoch = int(due_at.timestamp())

            pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == patient.id).first()
            pat_pref = db.query(PatientPreference).filter(PatientPreference.patient_id == patient.id).first()
            quiet_now = _is_in_quiet_hours(pat_pref, ref_now, tz_name)

            if log is None and due_at > ref_now - window:
                if (pref is None or pref.reminder_alerts) and not quiet_now:
                    created = dispatch_notification(
                        db,
                        user_id=patient.id,
                        title=f"Time to take {med.name}",
                        message=f"Your {when_str} dose ({med.dosage or 'scheduled dose'}) is due now.",
                        notification_type="reminder",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"reminder:{med.id}:{epoch}",
                    )
                    if created:
                        n_rem += 1
            elif log is None and due_at <= ref_now - (grace / 2) and due_at >= ref_now - grace:
                # Follow-up stage before final escalation: record as unconfirmed rather than emergency
                log = DoseLog(
                    medication_id=med.id,
                    schedule_id=sched.id,
                    patient_id=patient.id,
                    scheduled_for=due_at,
                    status="unconfirmed",
                    source="system",
                )
                db.add(log)
                db.flush()
                if (pref is None or pref.reminder_alerts) and not quiet_now:
                    created = dispatch_notification(
                        db,
                        user_id=patient.id,
                        title=f"Follow-up reminder: {med.name}",
                        message=f"Your {when_str} dose is still awaiting confirmation.",
                        notification_type="reminder",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"followup:{med.id}:{epoch}",
                    )
                    if created:
                        n_rem += 1
            elif log is not None and log.status == "snoozed" and log.snoozed_until is not None:
                snz = log.snoozed_until if log.snoozed_until.tzinfo else log.snoozed_until.replace(tzinfo=timezone.utc)
                if ref_now - window < snz <= ref_now:
                    snz_epoch = int(snz.timestamp())
                    created = dispatch_notification(
                        db,
                        user_id=patient.id,
                        title=f"Snoozed reminder: {med.name}",
                        message=f"You snoozed your {when_str} dose. It's time to take it now.",
                        notification_type="reminder",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"snooze:{log.id}:{snz_epoch}",
                    )
                    if created:
                        n_rem += 1

            # Check unconfirmed/missed escalation beyond full grace period
            is_overdue_unlogged = (log is None or log.status == "unconfirmed") and due_at < ref_now - grace
            is_overdue_snooze = False
            if log is not None and log.status == "snoozed":
                snz = log.snoozed_until if log.snoozed_until else due_at
                if snz.tzinfo is None:
                    snz = snz.replace(tzinfo=timezone.utc)
                is_overdue_snooze = snz < ref_now - grace

            if is_overdue_unlogged or is_overdue_snooze:
                if log is None:
                    log = DoseLog(
                        medication_id=med.id,
                        schedule_id=sched.id,
                        patient_id=patient.id,
                        scheduled_for=due_at,
                        status="missed",
                        source="system",
                    )
                    db.add(log)
                else:
                    log.status = "missed"
                    log.source = "system"
                    log.snoozed_until = None
                db.flush()
                n_missed += 1

                if pref is None or pref.missed_dose_alerts:
                    dispatch_notification(
                        db,
                        user_id=patient.id,
                        title=f"Missed dose: {med.name}",
                        message=f"Your {when_str} dose was not recorded and has been marked as missed.",
                        notification_type="missed_dose",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"missed:{med.id}:{epoch}:{patient.id}",
                    )

                if settings_row.caregiver_missed_alerts_enabled and (pat_pref is None or pat_pref.escalation_enabled):
                    assignments = (
                        db.query(CaregiverAssignment)
                        .filter(CaregiverAssignment.patient_id == patient.id, CaregiverAssignment.status == "active")
                        .all()
                    )
                    for ca in assignments:
                        revoked = (
                            db.query(PatientConsent)
                            .filter(
                                PatientConsent.patient_id == patient.id,
                                PatientConsent.caregiver_id == ca.caregiver_id,
                                PatientConsent.consent_type == "missed_dose_escalation",
                                PatientConsent.status == "revoked",
                            )
                            .first()
                        )
                        if revoked:
                            continue
                        cg_pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == ca.caregiver_id).first()
                        if cg_pref is None or cg_pref.missed_dose_alerts:
                            dispatch_notification(
                                db,
                                user_id=ca.caregiver_id,
                                title=f"Unconfirmed dose escalation: {patient.full_name}",
                                message=f"{patient.full_name}'s {when_str} dose of {med.name} remained unconfirmed after {int(grace.total_seconds() // 60)} minutes.",
                                notification_type="missed_dose",
                                related_patient_id=patient.id,
                                related_medication_id=med.id,
                                dedupe_key=f"missed:{med.id}:{epoch}:{ca.caregiver_id}",
                            )

    today_utc_str = ref_now.date().isoformat()
    if settings_row.low_stock_alerts_enabled:
        active_meds = (
            db.query(Medication, Profile)
            .join(Profile, Profile.id == Medication.patient_id)
            .filter(Medication.is_active.is_(True), Profile.is_active.is_(True))
            .all()
        )
        for med, patient in active_meds:
            scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id, MedicationSchedule.is_active.is_(True)).all()
            daily_use = float(med.dose_quantity) * scheduled_doses_per_day(scheds)
            if daily_use > 0 and (float(med.quantity_available) / daily_use) <= med.low_stock_days:
                days_left = math.floor(float(med.quantity_available) / daily_use)
                qty_str = f"{float(med.quantity_available):g}"
                msg_text = f"{med.name} has {qty_str} {med.unit}(s) left — about {days_left} day(s) of supply."

                pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == patient.id).first()
                if pref is None or pref.refill_alerts:
                    created = dispatch_notification(
                        db,
                        user_id=patient.id,
                        title=f"Refill soon: {med.name}",
                        message=msg_text,
                        notification_type="refill",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"lowstock:{med.id}:{today_utc_str}:{patient.id}",
                    )
                    if created:
                        n_low += 1

                assignments = (
                    db.query(CaregiverAssignment)
                    .filter(CaregiverAssignment.patient_id == patient.id, CaregiverAssignment.status == "active")
                    .all()
                )
                for ca in assignments:
                    created = dispatch_notification(
                        db,
                        user_id=ca.caregiver_id,
                        title=f"Low stock: {patient.full_name}",
                        message=msg_text,
                        notification_type="refill",
                        related_patient_id=patient.id,
                        related_medication_id=med.id,
                        dedupe_key=f"lowstock:{med.id}:{today_utc_str}:{ca.caregiver_id}",
                    )
                    if created:
                        n_low += 1

    if settings_row.expiry_alerts_enabled:
        today_d = ref_now.date()
        exp_meds = (
            db.query(Medication)
            .join(Profile, Profile.id == Medication.patient_id)
            .filter(
                Medication.is_active.is_(True),
                Profile.is_active.is_(True),
                Medication.end_date.isnot(None),
                Medication.end_date >= today_d,
                Medication.end_date <= today_d + timedelta(days=3),
            )
            .all()
        )
        for med in exp_meds:
            end_fmt = med.end_date.strftime("%b %d")
            created = dispatch_notification(
                db,
                user_id=med.patient_id,
                title=f"Prescription ending: {med.name}",
                message=f"Your course of {med.name} ends on {end_fmt}. Check with your doctor about renewing it.",
                notification_type="prescription_expiry",
                related_patient_id=med.patient_id,
                related_medication_id=med.id,
                dedupe_key=f"expiry:{med.id}:{med.end_date.isoformat()}",
            )
            if created:
                n_exp += 1

    db.commit()
    return {
        "reminders": n_rem,
        "missed": n_missed,
        "low_stock": n_low,
        "expiry": n_exp,
        "ran_at": ref_now.isoformat(),
    }

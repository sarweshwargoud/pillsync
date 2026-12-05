from datetime import date, datetime, timedelta, timezone
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.medication import DoseLog, Medication, MedicationSchedule, Prescription, StockAdjustment
from app.models.notification import Notification, NotificationDelivery
from app.models.user import CaregiverAssignment, Profile, UserRole
from app.schemas.admin import AuditLogSchema
from app.utils.time_utils import add_days_ymd, ymd_in_tz


def summarize_adherence(logs: list[DoseLog], now: datetime | None = None) -> dict:
    ref = now or datetime.now(timezone.utc)
    taken = 0
    missed = 0
    snoozed = 0
    for l in logs:
        sched = l.scheduled_for if l.scheduled_for.tzinfo else l.scheduled_for.replace(tzinfo=timezone.utc)
        if sched > ref:
            continue
        if l.status == "taken":
            taken += 1
        elif l.status == "missed":
            missed += 1
        elif l.status == "snoozed":
            snoozed += 1
    resolved = taken + missed
    rate = None if resolved == 0 else round((taken / resolved) * 1000) / 10
    return {"taken": taken, "missed": missed, "snoozed": snoozed, "rate": rate}


def build_patient_analytics(logs: list[DoseLog], tz: str, now: datetime | None = None) -> dict:
    ref = now or datetime.now(timezone.utc)
    today = ymd_in_tz(ref, tz)
    by_day: dict[str, list[DoseLog]] = {}
    for l in logs:
        k = ymd_in_tz(l.scheduled_for, tz)
        by_day.setdefault(k, []).append(l)

    daily = []
    start_daily = add_days_ymd(today, -13)
    cur = start_daily
    for _ in range(14):
        d_obj = date.fromisoformat(cur)
        label = d_obj.strftime("%b %d").replace(" 0", " ")
        summary = summarize_adherence(by_day.get(cur, []), ref)
        daily.append({"ymd": cur, "label": label, **summary})
        cur = add_days_ymd(cur, 1)

    weekly = []
    for i in range(8):
        end = add_days_ymd(today, -7 * (7 - i))
        start = add_days_ymd(end, -6)
        bucket = [l for y, arr in by_day.items() if start <= y <= end for l in arr]
        label = "This week" if i == 7 else date.fromisoformat(start).strftime("%b %d").replace(" 0", " ")
        weekly.append({"label": label, **summarize_adherence(bucket, ref)})

    monthly = []
    today_date = date.fromisoformat(today)
    for i in range(6):
        offset = 5 - i
        y = today_date.year
        m = today_date.month - offset
        while m <= 0:
            m += 12
            y -= 1
        key = f"{y:04d}-{m:02d}"
        bucket = [l for ymd, arr in by_day.items() if ymd.startswith(key) for l in arr]
        label = date(y, m, 1).strftime("%b")
        monthly.append({"label": label, **summarize_adherence(bucket, ref)})

    return {"daily": daily, "weekly": weekly, "monthly": monthly}


def get_admin_platform_stats(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    today = now.date()

    total_users = db.query(func.count(Profile.id)).scalar() or 0
    active_users = db.query(func.count(Profile.id)).filter(Profile.is_active.is_(True)).scalar() or 0
    total_patients = db.query(func.count(func.distinct(UserRole.user_id))).filter(UserRole.role == "patient").scalar() or 0
    total_caregivers = db.query(func.count(func.distinct(UserRole.user_id))).filter(UserRole.role == "caregiver").scalar() or 0
    total_admins = db.query(func.count(func.distinct(UserRole.user_id))).filter(UserRole.role == "admin").scalar() or 0
    total_medications = db.query(func.count(Medication.id)).scalar() or 0
    active_medications = db.query(func.count(Medication.id)).filter(Medication.is_active.is_(True)).scalar() or 0
    active_schedules = (
        db.query(func.count(MedicationSchedule.id))
        .join(Medication, Medication.id == MedicationSchedule.medication_id)
        .filter(MedicationSchedule.is_active.is_(True), Medication.is_active.is_(True))
        .scalar()
        or 0
    )
    total_reminders = db.query(func.count(Notification.id)).filter(Notification.notification_type == "reminder").scalar() or 0
    missed_events = db.query(func.count(DoseLog.id)).filter(DoseLog.status == "missed").scalar() or 0
    taken_events = db.query(func.count(DoseLog.id)).filter(DoseLog.status == "taken").scalar() or 0
    prescriptions_uploaded = db.query(func.count(Prescription.id)).scalar() or 0
    refill_alerts = db.query(func.count(Notification.id)).filter(Notification.notification_type == "refill").scalar() or 0
    active_assignments = db.query(func.count(CaregiverAssignment.id)).filter(CaregiverAssignment.status == "active").scalar() or 0
    events_24h = db.query(func.count(AuditLog.id)).filter(AuditLog.created_at > now - timedelta(hours=24)).scalar() or 0
    logins_7d = (
        db.query(func.count(AuditLog.id))
        .filter(AuditLog.action == "login", AuditLog.created_at > now - timedelta(days=7))
        .scalar()
        or 0
    )
    refills_30d = (
        db.query(func.count(StockAdjustment.id))
        .filter(StockAdjustment.reason == "refill", StockAdjustment.created_at > now - timedelta(days=30))
        .scalar()
        or 0
    )

    # 14-day adherence trend
    since_14 = datetime.combine(today - timedelta(days=13), datetime.min.time(), tzinfo=timezone.utc)
    recent_logs = db.query(DoseLog.scheduled_for, DoseLog.status).filter(DoseLog.scheduled_for >= since_14).all()
    trend_map: dict[str, dict[str, int]] = {}
    for offset in range(13, -1, -1):
        d_str = (today - timedelta(days=offset)).isoformat()
        trend_map[d_str] = {"taken": 0, "missed": 0}
    for sched, status_val in recent_logs:
        s_dt = sched if sched.tzinfo else sched.replace(tzinfo=timezone.utc)
        d_str = s_dt.astimezone(timezone.utc).date().isoformat()
        if d_str in trend_map and status_val in ("taken", "missed"):
            trend_map[d_str][status_val] += 1
    adherence_trend = [{"day": day, "taken": vals["taken"], "missed": vals["missed"]} for day, vals in trend_map.items()]
    daily_adherence = [
        {
            "ymd": day,
            "taken": vals["taken"],
            "missed": vals["missed"],
            "rate": None
            if (vals["taken"] + vals["missed"]) == 0
            else round((vals["taken"] / (vals["taken"] + vals["missed"])) * 1000) / 10,
        }
        for day, vals in trend_map.items()
    ]

    since_7 = datetime.combine(today - timedelta(days=6), datetime.min.time(), tzinfo=timezone.utc)
    doses_taken_7d = 0
    doses_missed_7d = 0
    for sched, status_val in recent_logs:
        s_dt = sched if sched.tzinfo else sched.replace(tzinfo=timezone.utc)
        if s_dt >= since_7:
            if status_val == "taken":
                doses_taken_7d += 1
            elif status_val == "missed":
                doses_missed_7d += 1
    resolved_7d = doses_taken_7d + doses_missed_7d
    adherence_rate_7d = None if resolved_7d == 0 else round((doses_taken_7d / resolved_7d) * 1000) / 10

    # 30-day registrations
    since_30 = datetime.combine(today - timedelta(days=29), datetime.min.time(), tzinfo=timezone.utc)
    reg_rows = db.query(Profile.created_at).filter(Profile.created_at >= since_30).all()
    reg_map: dict[str, int] = {(today - timedelta(days=offset)).isoformat(): 0 for offset in range(29, -1, -1)}
    for (created_at,) in reg_rows:
        c_dt = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        d_str = c_dt.astimezone(timezone.utc).date().isoformat()
        if d_str in reg_map:
            reg_map[d_str] += 1
    registrations = [{"day": day, "count": cnt} for day, cnt in reg_map.items()]
    daily_registrations = [{"ymd": day, "count": cnt} for day, cnt in reg_map.items()]

    # Notifications by type & missed-dose alerts
    notifications_total = db.query(func.count(Notification.id)).scalar() or 0
    missed_dose_alerts = (
        db.query(func.count(Notification.id)).filter(Notification.notification_type == "missed_dose").scalar() or 0
    )
    type_rows = db.query(Notification.notification_type, func.count(Notification.id)).group_by(Notification.notification_type).all()
    notifications_by_type = [{"type": t, "count": c} for t, c in type_rows]

    # Deliveries by status & channel summary
    deliv_rows = (
        db.query(NotificationDelivery.channel, NotificationDelivery.status, func.count(NotificationDelivery.id))
        .group_by(NotificationDelivery.channel, NotificationDelivery.status)
        .all()
    )
    deliveries_by_status = [{"channel": ch, "status": st, "count": cnt} for ch, st, cnt in deliv_rows]
    delivery_agg: dict[str, dict[str, int]] = {}
    for ch, st, cnt in deliv_rows:
        bucket = delivery_agg.setdefault(ch, {"channel": ch, "sent": 0, "failed": 0, "skipped": 0})
        if st == "delivered":
            bucket["sent"] += cnt
        elif st == "failed":
            bucket["failed"] += cnt
        else:
            bucket["skipped"] += cnt
    delivery_stats = list(delivery_agg.values())

    recent_audit_rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(15).all()
    recent_audit = [AuditLogSchema.model_validate(r).model_dump(mode="json") for r in recent_audit_rows]

    return {
        "total_users": total_users,
        "active_users": active_users,
        "total_patients": total_patients,
        "total_caregivers": total_caregivers,
        "total_admins": total_admins,
        "total_medications": total_medications,
        "active_medications": active_medications,
        "active_schedules": active_schedules,
        "total_reminders": total_reminders,
        "missed_events": missed_events,
        "taken_events": taken_events,
        "prescriptions_uploaded": prescriptions_uploaded,
        "refill_alerts": refill_alerts,
        "active_assignments": active_assignments,
        "events_24h": events_24h,
        "logins_7d": logins_7d,
        "refills_30d": refills_30d,
        "adherence_trend": adherence_trend,
        "registrations": registrations,
        "notifications_by_type": notifications_by_type,
        "deliveries_by_status": deliveries_by_status,
        "stats": {
            "total_users": total_users,
            "active_users": active_users,
            "patients": total_patients,
            "caregivers": total_caregivers,
            "admins": total_admins,
            "active_medications": active_medications,
            "adherence_rate_7d": adherence_rate_7d,
            "doses_taken_7d": doses_taken_7d,
            "doses_missed_7d": doses_missed_7d,
            "notifications_total": notifications_total,
            "low_stock_alerts": refill_alerts,
            "missed_dose_alerts": missed_dose_alerts,
            "prescriptions_total": prescriptions_uploaded,
            "active_caregiver_links": active_assignments,
            "refills_logged_30d": refills_30d,
            "logins_7d": logins_7d,
        },
        "daily_adherence": daily_adherence,
        "daily_registrations": daily_registrations,
        "delivery_stats": delivery_stats,
        "recent_audit": recent_audit,
    }

from datetime import date, datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.audit import AuditLog
from app.models.medication import (
    DoseLog,
    Medication,
    MedicationSchedule,
    Prescription,
    StockAdjustment,
)
from app.models.notification import NotificationPreference, SystemSettings
from app.models.user import CaregiverAssignment, Profile, UserRole
from app.services.notification_service import dispatch_notification
from app.services.refill_service import sync_inventory_and_prediction
from app.services.reminder_service import process_medication_reminders
from app.utils.time_utils import local_date_in_tz, zoned_to_utc

DEMO_ACCOUNTS = [
    {"email": "patient@pillsync.demo", "password": "Patient@123", "full_name": "Alex Morgan", "role": "patient", "dob": "1979-04-12", "phone": "+1 (555) 014-2290"},
    {"email": "caregiver@pillsync.demo", "password": "Caregiver@123", "full_name": "Jordan Smith", "role": "caregiver", "dob": "1986-09-03", "phone": "+1 (555) 017-8812"},
    {"email": "admin@pillsync.demo", "password": "Admin@123", "full_name": "System Administrator", "role": "admin", "dob": None, "phone": None},
    {"email": "maria.chen@pillsync.demo", "password": "DemoUser@123", "full_name": "Maria Chen", "role": "patient", "dob": "1952-02-21", "phone": "+1 (555) 013-4471"},
    {"email": "robert.james@pillsync.demo", "password": "DemoUser@123", "full_name": "Robert James", "role": "patient", "dob": "1946-11-30", "phone": "+1 (555) 019-2034"},
    {"email": "priya.patel@pillsync.demo", "password": "DemoUser@123", "full_name": "Priya Patel", "role": "patient", "dob": "1990-06-15", "phone": "+1 (555) 012-5560"},
    {"email": "sam.lee@pillsync.demo", "password": "DemoUser@123", "full_name": "Sam Lee", "role": "caregiver", "dob": "1983-01-08", "phone": "+1 (555) 016-3390"},
]


def _seed_demo_patient(db: Session, patient: Profile, tz: str, meds: list[dict], miss_every: int, now: datetime):
    today_local = local_date_in_tz(now, tz)
    for idx, m in enumerate(meds, start=1):
        end_d = (today_local + timedelta(days=m["end_in_days"])) if "end_in_days" in m else None
        med = Medication(
            patient_id=patient.id,
            name=m["name"],
            category=m["category"],
            dosage=m["dosage"],
            dose_quantity=float(m.get("dose_quantity", 1)),
            unit=m.get("unit", "tablet"),
            quantity_available=float(m["stock"]),
            initial_quantity=float(m["initial"]),
            frequency=m["frequency"],
            start_date=today_local - timedelta(days=30),
            end_date=end_d,
            food_instructions=m["food"],
            notes=m.get("notes"),
            low_stock_days=7,
            refill_lead_days=5,
        )
        db.add(med)
        db.flush()

        for tidx, hhmm in enumerate(m["times"], start=1):
            sched = MedicationSchedule(
                medication_id=med.id,
                patient_id=patient.id,
                time_of_day=f"{hhmm}:00",
                days_of_week=[0, 1, 2, 3, 4, 5, 6],
                timezone=tz,
                is_active=True,
            )
            db.add(sched)
            db.flush()

            for day_off in range(15):
                local_d = today_local - timedelta(days=day_off)
                due_at = zoned_to_utc(local_d, hhmm, tz)
                if due_at > now - timedelta(minutes=75):
                    continue
                is_missed = ((day_off * 3 + idx * 5 + tidx * 7) % miss_every) == 0
                status = "missed" if is_missed else "taken"
                actual_time = (due_at + timedelta(minutes=(day_off + idx * 4) % 35)) if status == "taken" else None
                db.add(
                    DoseLog(
                        medication_id=med.id,
                        schedule_id=sched.id,
                        patient_id=patient.id,
                        scheduled_for=due_at,
                        status=status,
                        actual_time=actual_time,
                        quantity_consumed=float(med.dose_quantity) if status == "taken" else 0.0,
                        source="system" if status == "missed" else "patient",
                    )
                )

        db.add(
            StockAdjustment(
                medication_id=med.id,
                patient_id=patient.id,
                change_amount=float(m["initial"]),
                reason="initial",
                note="Starting stock (demo data)",
                created_at=now - timedelta(days=30),
            )
        )
        if m.get("refilled"):
            db.add(
                StockAdjustment(
                    medication_id=med.id,
                    patient_id=patient.id,
                    change_amount=30.0,
                    reason="refill",
                    note="Pharmacy refill (demo data)",
                    created_at=now - timedelta(days=9),
                )
            )
        db.flush()
        sync_inventory_and_prediction(db, med, tz=tz)


def ensure_demo_accounts(db: Session, timezone_str: str = "Asia/Kolkata") -> dict:
    now = datetime.now(timezone.utc)
    if not db.query(SystemSettings).filter(SystemSettings.id == 1).first():
        db.add(SystemSettings(id=1))
        db.flush()

    created = 0
    profiles_by_email: dict[str, Profile] = {}

    for acc in DEMO_ACCOUNTS:
        prof = db.query(Profile).filter(Profile.email == acc["email"]).first()
        if not prof:
            prof = Profile(
                full_name=acc["full_name"],
                email=acc["email"],
                password_hash=hash_password(acc["password"]),
                phone=acc["phone"],
                date_of_birth=date.fromisoformat(acc["dob"]) if acc["dob"] else None,
                timezone=timezone_str or "Asia/Kolkata",
                is_active=True,
                is_demo=True,
            )
            db.add(prof)
            db.flush()
            db.add(UserRole(user_id=prof.id, role=acc["role"]))
            db.add(NotificationPreference(user_id=prof.id))
            created += 1
        else:
            # Keep demo logins working & active
            prof.is_active = True
            prof.is_demo = True
            if acc["email"] in ("patient@pillsync.demo", "caregiver@pillsync.demo", "admin@pillsync.demo"):
                prof.password_hash = hash_password(acc["password"])
        profiles_by_email[acc["email"]] = prof

    db.flush()

    alex = profiles_by_email["patient@pillsync.demo"]
    jordan = profiles_by_email["caregiver@pillsync.demo"]
    admin = profiles_by_email["admin@pillsync.demo"]
    maria = profiles_by_email["maria.chen@pillsync.demo"]
    robert = profiles_by_email["robert.james@pillsync.demo"]
    priya = profiles_by_email["priya.patel@pillsync.demo"]
    sam = profiles_by_email["sam.lee@pillsync.demo"]

    has_meds = db.query(Medication).filter(Medication.patient_id == alex.id).first() is not None
    if created > 0 or not has_meds:
        tz = timezone_str or alex.timezone or "Asia/Kolkata"
        for p in (alex, maria, robert, priya):
            p.timezone = tz

        # Clear any partial demo records for clean reset
        demo_patient_ids = [alex.id, maria.id, robert.id, priya.id]
        db.query(CaregiverAssignment).filter(
            (CaregiverAssignment.patient_id.in_(demo_patient_ids)) | (CaregiverAssignment.caregiver_id.in_([jordan.id, sam.id]))
        ).delete(synchronize_session=False)
        db.query(Medication).filter(Medication.patient_id.in_(demo_patient_ids)).delete(synchronize_session=False)
        db.query(Prescription).filter(Prescription.patient_id.in_(demo_patient_ids)).delete(synchronize_session=False)
        db.flush()

        _seed_demo_patient(
            db,
            alex,
            tz,
            [
                {"name": "Amlodipine", "category": "Blood Pressure", "dosage": "5 mg", "dose_quantity": 1, "unit": "tablet", "initial": 60, "stock": 34, "frequency": "once_daily", "food": "after_food", "times": ["08:00"], "notes": "Keeps blood pressure steady. Take at the same time each morning."},
                {"name": "Metformin", "category": "Diabetes", "dosage": "500 mg", "dose_quantity": 1, "unit": "tablet", "initial": 60, "stock": 9, "frequency": "twice_daily", "food": "with_food", "times": ["08:30", "20:00"], "notes": "Take with breakfast and dinner."},
                {"name": "Levothyroxine", "category": "Thyroid", "dosage": "50 mcg", "dose_quantity": 1, "unit": "tablet", "initial": 90, "stock": 52, "frequency": "once_daily", "food": "empty_stomach", "times": ["06:30"], "notes": "Take 30 minutes before breakfast with water."},
                {"name": "Vitamin D3", "category": "Vitamins", "dosage": "1000 IU", "dose_quantity": 1, "unit": "capsule", "initial": 90, "stock": 71, "frequency": "once_daily", "food": "with_food", "times": ["13:00"], "notes": "Daily supplement."},
                {"name": "Atorvastatin", "category": "Heart", "dosage": "20 mg", "dose_quantity": 1, "unit": "tablet", "initial": 30, "stock": 4, "frequency": "once_daily", "food": "any", "times": ["21:30"], "notes": "Cholesterol medicine, taken at night.", "refilled": True},
            ],
            9,
            now,
        )
        _seed_demo_patient(
            db,
            maria,
            tz,
            [
                {"name": "Lisinopril", "category": "Blood Pressure", "dosage": "10 mg", "dose_quantity": 1, "unit": "tablet", "initial": 60, "stock": 41, "frequency": "once_daily", "food": "any", "times": ["09:00"]},
                {"name": "Calcium + D", "category": "Vitamins", "dosage": "600 mg", "dose_quantity": 1, "unit": "tablet", "initial": 60, "stock": 38, "frequency": "once_daily", "food": "with_food", "times": ["13:30"]},
                {"name": "Aspirin", "category": "Heart", "dosage": "75 mg", "dose_quantity": 1, "unit": "tablet", "initial": 30, "stock": 22, "frequency": "once_daily", "food": "after_food", "times": ["20:30"]},
            ],
            23,
            now,
        )
        _seed_demo_patient(
            db,
            robert,
            tz,
            [
                {"name": "Glimepiride", "category": "Diabetes", "dosage": "2 mg", "dose_quantity": 1, "unit": "tablet", "initial": 30, "stock": 5, "frequency": "once_daily", "food": "before_food", "times": ["07:30"]},
                {"name": "Losartan", "category": "Blood Pressure", "dosage": "50 mg", "dose_quantity": 1, "unit": "tablet", "initial": 60, "stock": 27, "frequency": "once_daily", "food": "any", "times": ["09:30"]},
                {"name": "Amoxicillin", "category": "Antibiotics", "dosage": "500 mg", "dose_quantity": 1, "unit": "capsule", "initial": 21, "stock": 6, "frequency": "three_times_daily", "food": "after_food", "times": ["08:00", "14:00", "21:00"], "end_in_days": 2},
                {"name": "Clopidogrel", "category": "Heart", "dosage": "75 mg", "dose_quantity": 1, "unit": "tablet", "initial": 30, "stock": 18, "frequency": "once_daily", "food": "with_food", "times": ["19:30"]},
            ],
            3,
            now,
        )
        _seed_demo_patient(
            db,
            priya,
            tz,
            [
                {"name": "Levothyroxine", "category": "Thyroid", "dosage": "25 mcg", "dose_quantity": 1, "unit": "tablet", "initial": 90, "stock": 63, "frequency": "once_daily", "food": "empty_stomach", "times": ["07:00"]},
                {"name": "Iron + Folic Acid", "category": "Vitamins", "dosage": "1 tablet", "dose_quantity": 1, "unit": "tablet", "initial": 30, "stock": 12, "frequency": "once_daily", "food": "after_food", "times": ["14:00"]},
            ],
            6,
            now,
        )

        db.add_all([
            CaregiverAssignment(caregiver_id=jordan.id, patient_id=alex.id, status="active", can_manage_stock=True, relationship_label="Family member", assigned_by=admin.id, assigned_at=now - timedelta(days=28)),
            CaregiverAssignment(caregiver_id=jordan.id, patient_id=maria.id, status="active", can_manage_stock=False, relationship_label="Home care nurse", assigned_by=admin.id, assigned_at=now - timedelta(days=21)),
            CaregiverAssignment(caregiver_id=jordan.id, patient_id=robert.id, status="active", can_manage_stock=False, relationship_label="Home care nurse", assigned_by=admin.id, assigned_at=now - timedelta(days=14)),
            CaregiverAssignment(caregiver_id=sam.id, patient_id=priya.id, status="active", can_manage_stock=True, relationship_label="Spouse", assigned_by=admin.id, assigned_at=now - timedelta(days=10)),
        ])

        db.add(
            Prescription(
                patient_id=alex.id,
                file_name="cardiology-prescription.pdf",
                mime_type="application/pdf",
                verification_status="verified",
                extracted_text="Demo record — Atorvastatin 20 mg, once daily at night, 30 days.",
                uploaded_at=now - timedelta(days=12),
                verified_at=now - timedelta(days=12),
            )
        )

        dispatch_notification(
            db,
            user_id=alex.id,
            title="Welcome to PillSync",
            message="This is a demonstration account filled with sample data.",
            notification_type="system",
            related_patient_id=alex.id,
            dedupe_key=f"demo-welcome:{alex.id}",
            is_read=True,
            created_at=now - timedelta(days=20),
        )
        dispatch_notification(
            db,
            user_id=admin.id,
            title="Demo environment ready",
            message="Sample users, caregivers and medication records were created.",
            notification_type="system",
            dedupe_key=f"demo-ready:{admin.id}",
            is_read=False,
            created_at=now - timedelta(hours=1),
        )

        db.add_all([
            AuditLog(actor_id=admin.id, action="login", target_type="user", target_id=admin.id, details={"note": "demo data"}, created_at=now - timedelta(days=2)),
            AuditLog(actor_id=admin.id, action="settings_updated", target_type="system", target_id=None, details={"missed_dose_grace_minutes": 60, "note": "demo data"}, created_at=now - timedelta(days=2)),
            AuditLog(actor_id=jordan.id, action="login", target_type="user", target_id=jordan.id, details={"note": "demo data"}, created_at=now - timedelta(days=1)),
            AuditLog(actor_id=alex.id, action="login", target_type="user", target_id=alex.id, details={"note": "demo data"}, created_at=now - timedelta(hours=5)),
        ])
        db.flush()
        process_medication_reminders(db, now=now)

    db.commit()
    return {"created": created}

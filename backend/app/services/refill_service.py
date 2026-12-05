from datetime import datetime, timedelta, timezone
import math
from typing import Optional
from sqlalchemy.orm import Session

from app.models.medication import (
    DoseLog,
    Medication,
    MedicationSchedule,
    MedicineInventory,
    RefillPrediction,
)
from app.utils.time_utils import add_days_ymd, diff_days_ymd, ymd_in_tz

HISTORY_WINDOW_DAYS = 14
MIN_HISTORY_DAYS = 7


def _round2(n: float) -> float:
    return round(n * 100) / 100


def predict_refill(
    *,
    quantity_available: float,
    dose_quantity: float,
    doses_per_day: float,
    units_taken_in_window: float,
    history_days: int,
    low_stock_days: int,
    refill_lead_days: int,
    today: str,
) -> dict:
    scheduled_daily_use = _round2(dose_quantity * doses_per_day)
    observed_daily_use = (
        _round2(units_taken_in_window / history_days)
        if history_days >= MIN_HISTORY_DAYS
        else None
    )

    basis = "none"
    daily_use = 0.0
    if observed_daily_use is not None and observed_daily_use > 0:
        basis = "observed"
        daily_use = observed_daily_use
    elif scheduled_daily_use > 0:
        basis = "scheduled"
        daily_use = scheduled_daily_use

    if quantity_available <= 0:
        return {
            "scheduled_daily_use": scheduled_daily_use,
            "observed_daily_use": observed_daily_use,
            "daily_use": daily_use,
            "basis": basis,
            "days_remaining": 0,
            "depletion_date": today,
            "refill_date": today,
            "status": "out",
            "confidence": "high" if basis != "none" else "low",
        }
    if daily_use <= 0:
        return {
            "scheduled_daily_use": scheduled_daily_use,
            "observed_daily_use": observed_daily_use,
            "daily_use": daily_use,
            "basis": basis,
            "days_remaining": None,
            "depletion_date": None,
            "refill_date": None,
            "status": "no_schedule",
            "confidence": "low",
        }

    days_remaining = math.floor(quantity_available / daily_use)
    depletion_date = add_days_ymd(today, days_remaining)
    refill_offset = max(0, days_remaining - refill_lead_days)
    refill_date = add_days_ymd(today, refill_offset)
    status = (
        "critical"
        if days_remaining <= 3
        else "low"
        if days_remaining <= low_stock_days
        else "ok"
    )
    confidence = "high" if (basis == "observed" and history_days >= MIN_HISTORY_DAYS) else ("medium" if basis == "scheduled" else "low")
    return {
        "scheduled_daily_use": scheduled_daily_use,
        "observed_daily_use": observed_daily_use,
        "daily_use": daily_use,
        "basis": basis,
        "days_remaining": days_remaining,
        "depletion_date": depletion_date,
        "refill_date": refill_date,
        "status": status,
        "confidence": confidence,
    }


def scheduled_doses_per_day(schedules: list[MedicationSchedule]) -> float:
    return sum(len(s.days_of_week or []) / 7.0 for s in schedules if s.is_active)


def sync_inventory_and_prediction(
    db: Session,
    med: Medication,
    tz: str = "UTC",
    last_refill_at: Optional[datetime] = None,
) -> dict:
    """Keep medicine_inventory and refill_predictions tables synchronized with medication state."""
    now = datetime.now(timezone.utc)
    today = ymd_in_tz(now, tz)
    window_start = now - timedelta(days=HISTORY_WINDOW_DAYS)

    schedules = (
        db.query(MedicationSchedule)
        .filter(MedicationSchedule.medication_id == med.id)
        .all()
    )
    logs = (
        db.query(DoseLog)
        .filter(
            DoseLog.medication_id == med.id,
            DoseLog.status == "taken",
            DoseLog.scheduled_for >= window_start,
        )
        .all()
    )
    doses_per_day = scheduled_doses_per_day(schedules)
    days_since_start = max(0, diff_days_ymd(today, med.start_date))
    history_days = min(HISTORY_WINDOW_DAYS, days_since_start)
    units_taken = sum(float(l.quantity_consumed or 0) for l in logs)

    pred = predict_refill(
        quantity_available=float(med.quantity_available),
        dose_quantity=float(med.dose_quantity),
        doses_per_day=doses_per_day,
        units_taken_in_window=units_taken,
        history_days=history_days,
        low_stock_days=int(med.low_stock_days),
        refill_lead_days=int(med.refill_lead_days),
        today=today,
    )

    inv = db.query(MedicineInventory).filter(MedicineInventory.medication_id == med.id).first()
    if not inv:
        inv = MedicineInventory(
            medication_id=med.id,
            patient_id=med.patient_id,
            quantity_available=float(med.quantity_available),
            initial_quantity=float(med.initial_quantity),
            low_stock_days=med.low_stock_days,
            refill_lead_days=med.refill_lead_days,
            last_refill_at=last_refill_at,
        )
        db.add(inv)
    else:
        inv.quantity_available = float(med.quantity_available)
        inv.initial_quantity = float(med.initial_quantity)
        inv.low_stock_days = med.low_stock_days
        inv.refill_lead_days = med.refill_lead_days
        if last_refill_at is not None:
            inv.last_refill_at = last_refill_at

    rp = db.query(RefillPrediction).filter(RefillPrediction.medication_id == med.id).first()
    if not rp:
        rp = RefillPrediction(
            medication_id=med.id,
            patient_id=med.patient_id,
            scheduled_daily_use=pred["scheduled_daily_use"],
            observed_daily_use=pred["observed_daily_use"],
            daily_use=pred["daily_use"],
            basis=pred["basis"],
            days_remaining=pred["days_remaining"],
            depletion_date=pred["depletion_date"],
            recommended_refill_date=pred["refill_date"],
            status=pred["status"],
        )
        db.add(rp)
    else:
        rp.scheduled_daily_use = pred["scheduled_daily_use"]
        rp.observed_daily_use = pred["observed_daily_use"]
        rp.daily_use = pred["daily_use"]
        rp.basis = pred["basis"]
        rp.days_remaining = pred["days_remaining"]
        rp.depletion_date = pred["depletion_date"]
        rp.recommended_refill_date = pred["refill_date"]
        rp.status = pred["status"]

    return {**pred, "doses_per_day": _round2(doses_per_day)}

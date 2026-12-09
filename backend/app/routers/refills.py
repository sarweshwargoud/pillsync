from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.enhancements import InventoryTransaction
from app.models.medication import Medication, StockAdjustment
from app.models.user import Profile
from app.schemas.enhancements import InventoryTransactionSchema
from app.schemas.medication import (
    MedicationSchema,
    RefillPredictionItem,
    StockAdjustmentSchema,
    StockUpdateRequest,
)
from app.services.medicine_service import (
    apply_stock_adjustment,
    assert_can_manage_stock,
    assert_can_read_patient,
    notify_care_team_event,
    record_clinical_audit,
)
from app.services.refill_service import sync_inventory_and_prediction

router = APIRouter(prefix="/refills", tags=["Refills"])


@router.get("/predictions", response_model=list[RefillPredictionItem])
def get_refill_predictions(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    patient = db.get(Profile, target_patient)
    tz = patient.timezone if patient and patient.timezone else "UTC"

    meds = (
        db.query(Medication)
        .filter(Medication.patient_id == target_patient, Medication.is_active.is_(True))
        .order_by(Medication.name)
        .all()
    )
    items = []
    for m in meds:
        pred = sync_inventory_and_prediction(db, m, tz=tz)
        items.append(
            RefillPredictionItem(
                medication=MedicationSchema.model_validate(m),
                **pred,
            )
        )
    db.commit()
    items.sort(key=lambda x: x.days_remaining if x.days_remaining is not None else 9999)
    return items


@router.post("/update-stock", response_model=StockAdjustmentSchema)
def update_stock(
    payload: StockUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.get(Medication, payload.medication_id)
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    assert_can_manage_stock(db, current_user, med.patient_id)

    current_qty = float(med.quantity_available)
    is_add = payload.mode in ("refill", "purchase")
    change = payload.amount if is_add else (payload.amount - current_qty)
    if change == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Enter how many you added" if is_add else "That's the current stock",
        )
    reason = "refill" if is_add else "manual_adjustment"
    note_val = payload.note.strip() if payload.note else None
    if payload.mode == "purchase":
        note_val = f"Purchase: {note_val}" if note_val else "Purchase added to inventory"
    patient = db.get(Profile, med.patient_id)
    tz = patient.timezone if patient and patient.timezone else "UTC"

    adj = apply_stock_adjustment(
        db,
        med=med,
        actor_id=current_user.id,
        change_amount=change,
        reason=reason,
        note=note_val,
        tz=tz,
    )
    record_clinical_audit(
        db,
        actor=current_user,
        patient_id=med.patient_id,
        action="stock_adjusted",
        target_type="stock_adjustment",
        target_id=adj.id,
        previous_values={"quantity_available": current_qty},
        updated_values={"quantity_available": med.quantity_available, "reason": reason},
    )
    notify_care_team_event(
        db,
        patient_id=med.patient_id,
        actor=current_user,
        title="Medicine stock updated",
        patient_message=f"{current_user.full_name} updated stock count for one of your medicines.",
        caregiver_message=f"{patient.full_name if patient else 'A patient'}'s refill inventory was updated.",
        medication_id=med.id,
        notification_type="refill",
    )
    db.commit()
    db.refresh(adj)
    return StockAdjustmentSchema.model_validate(adj)


@router.get("/history", response_model=list[StockAdjustmentSchema])
def get_refill_history(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    rows = (
        db.query(StockAdjustment)
        .filter(StockAdjustment.patient_id == target_patient)
        .order_by(StockAdjustment.created_at.desc())
        .limit(200)
        .all()
    )
    return [StockAdjustmentSchema.model_validate(r) for r in rows]


@router.get("/transactions", response_model=list[InventoryTransactionSchema])
def get_inventory_transactions(
    patient_id: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_patient = patient_id or current_user.id
    assert_can_read_patient(db, current_user, target_patient)
    med_ids = [m.id for m in db.query(Medication.id).filter(Medication.patient_id == target_patient).all()]
    if not med_ids:
        return []
    rows = (
        db.query(InventoryTransaction)
        .filter(InventoryTransaction.medication_id.in_(med_ids))
        .order_by(InventoryTransaction.created_at.desc())
        .limit(200)
        .all()
    )
    return [InventoryTransactionSchema.model_validate(r) for r in rows]

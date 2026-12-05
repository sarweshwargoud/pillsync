from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.medication import MedicationSchedule
from app.models.user import Profile
from app.schemas.auth import ProfileSchema, ProfileUpdateRequest

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=ProfileSchema)
def read_own_profile(current_user: Profile = Depends(get_current_user)):
    return ProfileSchema.model_validate(current_user)


@router.put("/me", response_model=ProfileSchema)
def update_own_profile(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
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
        if "patient" in current_user.role_names:
            db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == current_user.id).update(
                {"timezone": payload.timezone}
            )
    db.commit()
    db.refresh(current_user)
    return ProfileSchema.model_validate(current_user)

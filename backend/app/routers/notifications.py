from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.notification import Notification, NotificationPreference
from app.models.user import Profile
from app.schemas.notification import (
    NotificationPreferencesSchema,
    NotificationPreferencesUpdate,
    NotificationReadUpdate,
    NotificationSchema,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=list[NotificationSchema])
def list_notifications(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(200)
        .all()
    )
    return [NotificationSchema.model_validate(n) for n in rows]


@router.put("/read-all")
def mark_all_read(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read.is_(False),
    ).update({"is_read": True})
    db.commit()
    return {"ok": True}


@router.put("/{notification_id}/read", response_model=NotificationSchema)
def set_notification_read(
    notification_id: str,
    payload: NotificationReadUpdate | None = None,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notif.is_read = payload.is_read if payload is not None else True
    db.commit()
    db.refresh(notif)
    return NotificationSchema.model_validate(notif)


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    db.delete(notif)
    db.commit()
    return {"ok": True}


@router.get("/preferences", response_model=NotificationPreferencesSchema)
def get_preferences(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == current_user.id).first()
    if not pref:
        pref = NotificationPreference(user_id=current_user.id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return NotificationPreferencesSchema.model_validate(pref)


@router.put("/preferences", response_model=NotificationPreferencesSchema)
def update_preferences(
    payload: NotificationPreferencesUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == current_user.id).first()
    if not pref:
        pref = NotificationPreference(user_id=current_user.id)
        db.add(pref)
        db.flush()

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(pref, field, value)

    db.commit()
    db.refresh(pref)
    return NotificationPreferencesSchema.model_validate(pref)

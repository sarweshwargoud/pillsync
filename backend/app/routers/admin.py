from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.audit import AuditLog
from app.models.enhancements import NotificationDeliveryLog, VoiceInteraction
from app.models.notification import NotificationDelivery, SystemSettings
from app.models.user import CaregiverAssignment, Profile, UserRole
from app.schemas.admin import (
    AdminUserSchema,
    AdminUserUpdateRequest,
    AuditLogSchema,
    NotificationDeliverySchema,
    SystemSettingsSchema,
    SystemSettingsUpdate,
)
from app.schemas.caregiver import CaregiverAssignmentSchema
from app.services.analytics_service import get_admin_platform_stats
from app.services.language_service import get_language_service_status
from app.services.notification_service import get_channel_status

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/dashboard")
def get_admin_dashboard(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return get_admin_platform_stats(db)


@router.get("/analytics")
def get_admin_analytics(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return get_admin_platform_stats(db)


@router.get("/users", response_model=list[AdminUserSchema])
def list_users(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(Profile).order_by(Profile.created_at.desc()).all()
    return [AdminUserSchema.model_validate(u) for u in rows]


@router.put("/users/{user_id}", response_model=AdminUserSchema)
def update_user(
    user_id: str,
    payload: AdminUserUpdateRequest,
    current_admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    user = db.get(Profile, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None

    if payload.is_active is not None and payload.is_active != user.is_active:
        if user.id == current_admin.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can't deactivate your own account.")
        user.is_active = payload.is_active
        db.add(
            AuditLog(
                actor_id=current_admin.id,
                action="account_activated" if payload.is_active else "account_deactivated",
                target_type="user",
                target_id=user.id,
                details={"email": user.email},
            )
        )

    if payload.role is not None and payload.role not in user.role_names:
        if user.id == current_admin.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can't change your own role.")
        old_roles = list(user.user_roles)
        for r in old_roles:
            db.add(
                AuditLog(
                    actor_id=current_admin.id,
                    action="role_removed",
                    target_type="user",
                    target_id=user.id,
                    details={"role": r.role},
                )
            )
            db.delete(r)
        db.flush()
        db.add(UserRole(user_id=user.id, role=payload.role))
        db.add(
            AuditLog(
                actor_id=current_admin.id,
                action="role_assigned",
                target_type="user",
                target_id=user.id,
                details={"role": payload.role},
            )
        )

    db.commit()
    db.refresh(user)
    return AdminUserSchema.model_validate(user)


@router.get("/assignments", response_model=list[CaregiverAssignmentSchema])
def list_all_assignments(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(CaregiverAssignment).order_by(CaregiverAssignment.assigned_at.desc()).all()
    return [CaregiverAssignmentSchema.model_validate(r) for r in rows]


@router.get("/audit-logs", response_model=list[AuditLogSchema])
def get_audit_logs(
    limit: int = Query(default=500, ge=1, le=2000),
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [AuditLogSchema.model_validate(r) for r in rows]


@router.get("/settings", response_model=SystemSettingsSchema)
def get_system_settings(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(SystemSettings).filter(SystemSettings.id == 1).first()
    if not row:
        row = SystemSettings(id=1)
        db.add(row)
        db.commit()
        db.refresh(row)
    return SystemSettingsSchema.model_validate(row)


@router.put("/settings", response_model=SystemSettingsSchema)
def update_system_settings(
    payload: SystemSettingsUpdate,
    current_admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    row = db.query(SystemSettings).filter(SystemSettings.id == 1).first()
    if not row:
        row = SystemSettings(id=1)
        db.add(row)
        db.flush()

    row.missed_dose_grace_minutes = payload.missed_dose_grace_minutes
    row.reminder_window_minutes = payload.reminder_window_minutes
    row.low_stock_alerts_enabled = payload.low_stock_alerts_enabled
    row.expiry_alerts_enabled = payload.expiry_alerts_enabled
    row.caregiver_missed_alerts_enabled = payload.caregiver_missed_alerts_enabled
    row.updated_by = current_admin.id

    db.add(
        AuditLog(
            actor_id=current_admin.id,
            action="settings_updated",
            target_type="system",
            target_id=None,
            details={
                "missed_dose_grace_minutes": payload.missed_dose_grace_minutes,
                "reminder_window_minutes": payload.reminder_window_minutes,
                "low_stock_alerts_enabled": payload.low_stock_alerts_enabled,
                "expiry_alerts_enabled": payload.expiry_alerts_enabled,
                "caregiver_missed_alerts_enabled": payload.caregiver_missed_alerts_enabled,
            },
        )
    )
    db.commit()
    db.refresh(row)
    return SystemSettingsSchema.model_validate(row)


@router.get("/deliveries", response_model=list[NotificationDeliverySchema])
def list_delivery_logs(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = db.query(NotificationDelivery).order_by(NotificationDelivery.created_at.desc()).limit(300).all()
    return [NotificationDeliverySchema.model_validate(r) for r in rows]


@router.get("/channels")
def list_channel_status(_admin: Profile = Depends(require_roles("admin"))):
    return get_channel_status()


@router.get("/language-services")
def admin_language_services(
    _admin: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    status_info = get_language_service_status()
    total_voice = db.query(VoiceInteraction).count()
    retry_total = db.query(NotificationDeliveryLog).filter(NotificationDeliveryLog.retry_count > 0).count()
    return {
        **status_info,
        "voice_interactions_count": total_voice,
        "delivery_retries_count": retry_total,
    }

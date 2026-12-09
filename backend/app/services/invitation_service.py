import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.permissions import (
    DEFAULT_VIEW_ONLY_PERMISSIONS,
    effective_permissions,
    normalize_permissions,
)
from app.models.audit import AuditLog
from app.models.enhancements import CaregiverPermission, PatientConsent
from app.models.user import CaregiverAssignment, CaregiverInvitation, Profile
from app.schemas.invitation import (
    CaregiverInvitationSchema,
    InvitationCreateResponse,
    InvitationPreviewResponse,
)
from app.services.notification_service import _send_email, _send_sms, dispatch_notification


def hash_invite_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _norm_phone(phone: Optional[str]) -> str:
    if not phone:
        return ""
    digits = "".join(ch for ch in phone if ch.isdigit())
    return digits[-10:] if len(digits) > 10 else digits


def _find_profile_by_contact(
    db: Session,
    *,
    email: Optional[str] = None,
    phone: Optional[str] = None,
) -> Optional[Profile]:
    if email:
        found = db.query(Profile).filter(func.lower(Profile.email) == email.strip().lower()).first()
        if found:
            return found
    norm_p = _norm_phone(phone)
    if norm_p:
        candidates = db.query(Profile).filter(Profile.phone.isnot(None)).all()
        for c in candidates:
            if _norm_phone(c.phone) == norm_p:
                return c
    return None


def _matches_recipient(inv: CaregiverInvitation, user: Profile) -> bool:
    if inv.invitee_user_id and inv.invitee_user_id == user.id:
        return True
    if inv.invitee_email and user.email and inv.invitee_email.strip().lower() == user.email.strip().lower():
        return True
    if inv.invitee_phone and user.phone and _norm_phone(inv.invitee_phone) == _norm_phone(user.phone):
        return bool(_norm_phone(inv.invitee_phone))
    return False


def to_invitation_schema(inv: CaregiverInvitation) -> CaregiverInvitationSchema:
    inviter = getattr(inv, "inviter", None)
    return CaregiverInvitationSchema(
        id=inv.id,
        direction=inv.direction,
        inviter_user_id=inv.inviter_user_id,
        inviter_name=inviter.full_name if inviter else None,
        inviter_email=inviter.email if inviter else None,
        inviter_role=inviter.primary_role if inviter else None,
        invitee_user_id=inv.invitee_user_id,
        invitee_name=inv.invitee_name,
        invitee_email=inv.invitee_email,
        invitee_phone=inv.invitee_phone,
        patient_id=inv.patient_id,
        caregiver_id=inv.caregiver_id,
        relationship=inv.relationship_label,
        requested_permissions=inv.requested_permissions or [],
        message=inv.message,
        invitation_status=inv.invitation_status,
        expires_at=inv.expires_at,
        accepted_at=inv.accepted_at,
        responded_at=inv.responded_at,
        created_at=inv.created_at,
        updated_at=inv.updated_at,
    )


def sync_caregiver_permission_rows(
    db: Session,
    *,
    caregiver_id: str,
    patient_id: str,
    permissions: list[str],
) -> None:
    now = datetime.now(timezone.utc)
    existing = (
        db.query(CaregiverPermission)
        .filter(
            CaregiverPermission.caregiver_id == caregiver_id,
            CaregiverPermission.patient_id == patient_id,
        )
        .all()
    )
    active_map = {r.permission_type: r for r in existing if r.revoked_at is None}
    desired = set(permissions)

    for perm_type, row in active_map.items():
        if perm_type not in desired:
            row.revoked_at = now
    for perm_type in desired:
        if perm_type not in active_map:
            db.add(
                CaregiverPermission(
                    caregiver_id=caregiver_id,
                    patient_id=patient_id,
                    permission_type=perm_type,
                    granted_at=now,
                )
            )


def activate_caregiver_assignment(
    db: Session,
    *,
    caregiver: Profile,
    patient: Profile,
    actor: Profile,
    relationship: Optional[str] = None,
    can_manage_stock: Optional[bool] = None,
    permissions: Optional[list[str]] = None,
    audit_action: str = "caregiver_assigned",
) -> CaregiverAssignment:
    existing = (
        db.query(CaregiverAssignment)
        .filter(
            CaregiverAssignment.caregiver_id == caregiver.id,
            CaregiverAssignment.patient_id == patient.id,
        )
        .first()
    )
    now = datetime.now(timezone.utc)
    already_active = False

    if permissions is not None:
        resolved_perms = normalize_permissions(permissions, can_manage_stock=can_manage_stock)
    else:
        base = list(DEFAULT_VIEW_ONLY_PERMISSIONS)
        if can_manage_stock:
            base.append("manage_refills")
        resolved_perms = normalize_permissions(base)

    stock_flag = "manage_refills" in resolved_perms if permissions is not None or can_manage_stock is not None else False

    if existing:
        already_active = existing.status == "active"
        prev_snapshot = {
            "status": existing.status,
            "permissions": effective_permissions(existing),
            "can_manage_stock": existing.can_manage_stock,
        }
        existing.status = "active"
        existing.removed_at = None
        existing.revoked_at = None
        existing.assigned_at = now if not already_active else existing.assigned_at
        existing.permissions = resolved_perms
        existing.can_manage_stock = stock_flag
        if relationship is not None:
            existing.relationship_label = relationship.strip() or existing.relationship_label
        row = existing
    else:
        prev_snapshot = None
        row = CaregiverAssignment(
            caregiver_id=caregiver.id,
            patient_id=patient.id,
            status="active",
            can_manage_stock=stock_flag,
            permissions=resolved_perms,
            relationship_label=relationship.strip() if relationship else None,
            assigned_by=actor.id,
            assigned_at=now,
        )
        db.add(row)

    db.flush()
    sync_caregiver_permission_rows(
        db, caregiver_id=caregiver.id, patient_id=patient.id, permissions=resolved_perms
    )
    if "receive_notifications" in resolved_perms:
        db.add(
            PatientConsent(
                patient_id=patient.id,
                caregiver_id=caregiver.id,
                consent_type="missed_dose_escalation",
                status="granted",
            )
        )

    if not already_active:
        source = "patient" if actor.id == patient.id else ("caregiver" if "caregiver" in actor.role_names else "admin")
        db.add(
            AuditLog(
                actor_id=actor.id,
                patient_id=patient.id,
                action=audit_action,
                target_type="assignment",
                target_id=row.id,
                source=source,
                previous_values=prev_snapshot,
                updated_values={"status": "active", "permissions": resolved_perms},
                details={"caregiver": caregiver.full_name, "patient": patient.full_name},
            )
        )
        dispatch_notification(
            db,
            user_id=caregiver.id,
            title="Invitation accepted — patient connected",
            message=f"You are now connected with {patient.full_name}.",
            notification_type="caregiver",
            related_patient_id=patient.id,
        )
        dispatch_notification(
            db,
            user_id=patient.id,
            title="Caregiver connected",
            message=f"{caregiver.full_name} can now assist with your medication schedule based on your chosen permissions.",
            notification_type="caregiver",
            related_patient_id=patient.id,
        )

    return row


def _expire_stale_invitations(db: Session) -> None:
    now = datetime.now(timezone.utc)
    stale = (
        db.query(CaregiverInvitation)
        .filter(
            CaregiverInvitation.invitation_status == "pending",
            CaregiverInvitation.expires_at <= now,
        )
        .all()
    )
    for inv in stale:
        inv.invitation_status = "expired"


def _dispatch_invitation_channels(
    db: Session,
    *,
    inv: CaregiverInvitation,
    inviter: Profile,
    raw_token: str,
    target_user: Optional[Profile],
) -> tuple[str, str, Optional[str], Optional[str], Optional[str]]:
    invite_path = f"/invite?token={raw_token}"
    invite_url = f"{settings.FRONTEND_URL.rstrip('/')}{invite_path}"

    is_pt_to_cg = inv.direction == "patient_to_caregiver"
    role_desc = "caregiver" if is_pt_to_cg else "patient"
    rel_text = f" ({inv.relationship_label})" if inv.relationship_label else ""
    msg_text = f"\n\nMessage: {inv.message}" if inv.message else ""

    email_status, email_detail = "not_configured", "No email address provided"
    if inv.invitee_email:
        subject = f"PillSync {role_desc} invitation from {inviter.full_name}"
        body = (
            f"Hello{(' ' + inv.invitee_name) if inv.invitee_name else ''},\n\n"
            f"{inviter.full_name} invited you to connect on PillSync{rel_text}.{msg_text}\n\n"
            f"Review and respond using this link:\n{invite_url}\n\n"
            f"This invitation expires in 7 days. Access is only granted if you accept."
        )
        email_status, email_detail = _send_email(inv.invitee_email, subject, body)

    sms_status, sms_detail = None, None
    if inv.invitee_phone:
        sms_status, sms_detail = _send_sms(
            inv.invitee_phone,
            f"PillSync invitation from {inviter.full_name}",
            f"{inviter.full_name} invited you to connect on PillSync. Review & respond: {invite_url}",
        )

    if target_user:
        dispatch_notification(
            db,
            user_id=target_user.id,
            title=f"Invitation from {inviter.full_name}",
            message=f"{inviter.full_name} sent you a PillSync connection invitation{rel_text}. Open Family & Caregiver Access or visit {invite_url} to accept or decline.",
            notification_type="caregiver",
            related_patient_id=inv.patient_id if inv.patient_id else None,
        )

    return invite_path, invite_url, email_status, email_detail, sms_status, sms_detail


def create_invitation(
    db: Session,
    *,
    inviter: Profile,
    direction: Optional[str],
    invitee_name: Optional[str],
    invitee_email: Optional[str],
    invitee_phone: Optional[str],
    relationship: Optional[str],
    requested_permissions: Optional[list[str]],
    can_manage_stock: Optional[bool],
    message: Optional[str],
    expires_in_days: int = 7,
) -> InvitationCreateResponse:
    _expire_stale_invitations(db)

    resolved_direction = direction
    if not resolved_direction:
        resolved_direction = "caregiver_to_patient" if "caregiver" in inviter.role_names and "patient" not in inviter.role_names else "patient_to_caregiver"

    if resolved_direction == "patient_to_caregiver" and "patient" not in inviter.role_names:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only patients can invite caregivers.")
    if resolved_direction == "caregiver_to_patient" and "caregiver" not in inviter.role_names:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only caregivers can invite patients.")

    clean_email = invitee_email.strip().lower() if invitee_email else None
    clean_phone = invitee_phone.strip() if invitee_phone and invitee_phone.strip() else None

    if clean_email and clean_email == inviter.email.strip().lower():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot invite your own account.")
    if clean_phone and inviter.phone and _norm_phone(clean_phone) == _norm_phone(inviter.phone):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot invite your own phone number.")

    target_user = _find_profile_by_contact(db, email=clean_email, phone=clean_phone)
    if target_user and target_user.id == inviter.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot invite yourself.")

    if target_user:
        if resolved_direction == "patient_to_caregiver" and "caregiver" not in target_user.role_names:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That account is not registered as a caregiver.",
            )
        if resolved_direction == "caregiver_to_patient" and "patient" not in target_user.role_names:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That account is not registered as a patient.",
            )

        pt_id = inviter.id if resolved_direction == "patient_to_caregiver" else target_user.id
        cg_id = target_user.id if resolved_direction == "patient_to_caregiver" else inviter.id
        existing_link = (
            db.query(CaregiverAssignment)
            .filter(
                CaregiverAssignment.patient_id == pt_id,
                CaregiverAssignment.caregiver_id == cg_id,
                CaregiverAssignment.status == "active",
            )
            .first()
        )
        if existing_link:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An active connection already exists between these accounts.",
            )

    dup_filters = [
        CaregiverInvitation.inviter_user_id == inviter.id,
        CaregiverInvitation.direction == resolved_direction,
        CaregiverInvitation.invitation_status == "pending",
    ]
    contact_ors = []
    if clean_email:
        contact_ors.append(func.lower(CaregiverInvitation.invitee_email) == clean_email)
    if clean_phone:
        contact_ors.append(CaregiverInvitation.invitee_phone == clean_phone)
    if target_user:
        contact_ors.append(CaregiverInvitation.invitee_user_id == target_user.id)

    if contact_ors:
        dup = db.query(CaregiverInvitation).filter(*dup_filters, or_(*contact_ors)).first()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A pending invitation already exists for this person. Resend or cancel it instead.",
            )

    default_base = list(DEFAULT_VIEW_ONLY_PERMISSIONS)
    if can_manage_stock:
        default_base.append("manage_refills")
    perms = (
        normalize_permissions(requested_permissions, can_manage_stock=can_manage_stock)
        if requested_permissions is not None
        else normalize_permissions(default_base)
    )

    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=expires_in_days)

    inv = CaregiverInvitation(
        direction=resolved_direction,
        inviter_user_id=inviter.id,
        invitee_user_id=target_user.id if target_user else None,
        invitee_name=invitee_name.strip() if invitee_name and invitee_name.strip() else (target_user.full_name if target_user else None),
        invitee_email=clean_email,
        invitee_phone=clean_phone,
        invitation_token_hash=hash_invite_token(raw_token),
        patient_id=inviter.id if resolved_direction == "patient_to_caregiver" else (target_user.id if target_user else None),
        caregiver_id=(target_user.id if target_user else None) if resolved_direction == "patient_to_caregiver" else inviter.id,
        relationship_label=relationship.strip() if relationship and relationship.strip() else None,
        requested_permissions=perms,
        message=message.strip() if message and message.strip() else None,
        invitation_status="pending",
        expires_at=expires_at,
    )
    db.add(inv)
    db.flush()

    invite_path, invite_url, email_status, email_detail, sms_status, sms_detail = _dispatch_invitation_channels(
        db, inv=inv, inviter=inviter, raw_token=raw_token, target_user=target_user
    )

    db.add(
        AuditLog(
            actor_id=inviter.id,
            patient_id=inv.patient_id,
            action="invitation_sent",
            target_type="invitation",
            target_id=inv.id,
            source="patient" if resolved_direction == "patient_to_caregiver" else "caregiver",
            details={
                "direction": resolved_direction,
                "invitee_email": clean_email,
                "invitee_phone": clean_phone,
                "email_status": email_status,
                "sms_status": sms_status,
            },
        )
    )
    db.commit()
    db.refresh(inv)

    return InvitationCreateResponse(
        ok=True,
        invitation=to_invitation_schema(inv),
        existing_account=bool(target_user),
        invite_token=raw_token,
        invite_path=invite_path,
        invite_url=invite_url,
        email_sent=email_status == "delivered",
        email_status=email_status or "not_configured",
        email_detail=email_detail,
        sms_status=sms_status,
        sms_detail=sms_detail,
    )


def preview_invitation_by_token(db: Session, raw_token: str) -> InvitationPreviewResponse:
    now = datetime.now(timezone.utc)
    inv = (
        db.query(CaregiverInvitation)
        .filter(CaregiverInvitation.invitation_token_hash == hash_invite_token(raw_token))
        .first()
    )
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation link is invalid or not found.")

    exp = _as_utc(inv.expires_at)
    if inv.invitation_status == "pending" and exp and exp <= now:
        inv.invitation_status = "expired"
        db.commit()
        db.refresh(inv)

    inviter = inv.inviter
    patient = inv.patient
    caregiver = inv.caregiver
    target_user = _find_profile_by_contact(db, email=inv.invitee_email, phone=inv.invitee_phone)
    perms = inv.requested_permissions or list(DEFAULT_VIEW_ONLY_PERMISSIONS)
    is_pt_to_cg = inv.direction == "patient_to_caregiver"

    return InvitationPreviewResponse(
        valid=inv.invitation_status == "pending",
        invitation_id=inv.id,
        direction=inv.direction,
        inviter_name=inviter.full_name if inviter else "PillSync User",
        inviter_role="patient" if is_pt_to_cg else "caregiver",
        caregiver_name=caregiver.full_name if caregiver else (inviter.full_name if not is_pt_to_cg else inv.invitee_name),
        patient_name=patient.full_name if patient else (inviter.full_name if is_pt_to_cg else inv.invitee_name),
        patient_email=inv.invitee_email if not is_pt_to_cg else (patient.email if patient else None),
        invitee_email=inv.invitee_email,
        invitee_phone=inv.invitee_phone,
        relationship=inv.relationship_label,
        requested_permissions=perms,
        can_manage_stock="manage_refills" in perms,
        message=inv.message,
        invitation_status=inv.invitation_status,
        expires_at=inv.expires_at,
        existing_patient=bool(target_user and "patient" in target_user.role_names) if not is_pt_to_cg else False,
        existing_account=bool(target_user),
    )


def _resolve_invitation(
    db: Session,
    *,
    invitation_id: Optional[str] = None,
    raw_token: Optional[str] = None,
) -> CaregiverInvitation:
    inv = None
    if invitation_id:
        inv = db.get(CaregiverInvitation, invitation_id)
    elif raw_token:
        inv = (
            db.query(CaregiverInvitation)
            .filter(CaregiverInvitation.invitation_token_hash == hash_invite_token(raw_token))
            .first()
        )
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found.")
    return inv


def accept_invitation(
    db: Session,
    current_user: Profile,
    *,
    invitation_id: Optional[str] = None,
    raw_token: Optional[str] = None,
) -> tuple[CaregiverInvitation, CaregiverAssignment]:
    inv = _resolve_invitation(db, invitation_id=invitation_id, raw_token=raw_token)
    now = datetime.now(timezone.utc)
    exp = _as_utc(inv.expires_at)

    if inv.invitation_status == "pending" and exp and exp <= now:
        inv.invitation_status = "expired"
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This invitation has expired.")

    if inv.invitation_status == "accepted":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This invitation has already been accepted.")
    if inv.invitation_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This invitation cannot be accepted (status: {inv.invitation_status}).",
        )

    if not _matches_recipient(inv, current_user):
        expected = inv.invitee_email or inv.invitee_phone or "another account"
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This invitation was sent to {expected}. Sign in with that account to respond.",
        )

    if inv.direction == "caregiver_to_patient":
        if "patient" not in current_user.role_names:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A patient role is required to accept this invitation.")
        caregiver = db.get(Profile, inv.caregiver_id or inv.inviter_user_id)
        patient = current_user
        inv.patient_id = patient.id
    else:
        if "caregiver" not in current_user.role_names:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A caregiver role is required to accept this invitation.")
        patient = db.get(Profile, inv.patient_id or inv.inviter_user_id)
        caregiver = current_user
        inv.caregiver_id = caregiver.id

    if not caregiver or not caregiver.is_active or not patient or not patient.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inviter account is no longer active.")
    if caregiver.id == patient.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Patient and caregiver must be different accounts.")

    inv.invitee_user_id = current_user.id
    inv.invitation_status = "accepted"
    inv.accepted_at = now
    inv.responded_at = now

    assignment = activate_caregiver_assignment(
        db,
        caregiver=caregiver,
        patient=patient,
        actor=current_user,
        relationship=inv.relationship_label,
        permissions=inv.requested_permissions or list(DEFAULT_VIEW_ONLY_PERMISSIONS),
        audit_action="invitation_accepted",
    )
    db.commit()
    db.refresh(inv)
    db.refresh(assignment)
    return inv, assignment


def reject_invitation(
    db: Session,
    current_user: Profile,
    *,
    invitation_id: Optional[str] = None,
    raw_token: Optional[str] = None,
) -> CaregiverInvitation:
    inv = _resolve_invitation(db, invitation_id=invitation_id, raw_token=raw_token)
    now = datetime.now(timezone.utc)
    if inv.invitation_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot reject invitation with status '{inv.invitation_status}'.",
        )
    if not _matches_recipient(inv, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to respond to this invitation.")

    inv.invitee_user_id = current_user.id
    inv.invitation_status = "rejected"
    inv.responded_at = now

    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=inv.patient_id,
            action="invitation_rejected",
            target_type="invitation",
            target_id=inv.id,
            source="patient" if "patient" in current_user.role_names else "caregiver",
            details={"direction": inv.direction},
        )
    )
    dispatch_notification(
        db,
        user_id=inv.inviter_user_id,
        title="Invitation declined",
        message=f"{current_user.full_name} declined your PillSync connection invitation.",
        notification_type="caregiver",
    )
    db.commit()
    db.refresh(inv)
    return inv


def cancel_invitation(db: Session, current_user: Profile, invitation_id: str) -> CaregiverInvitation:
    inv = _resolve_invitation(db, invitation_id=invitation_id)
    if inv.inviter_user_id != current_user.id and "admin" not in current_user.role_names:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the sender can cancel this invitation.")
    if inv.invitation_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only pending invitations can be cancelled (current status: {inv.invitation_status}).",
        )
    inv.invitation_status = "cancelled"
    inv.responded_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=inv.patient_id,
            action="invitation_cancelled",
            target_type="invitation",
            target_id=inv.id,
            source="patient" if inv.inviter_user_id == inv.patient_id else "caregiver",
        )
    )
    db.commit()
    db.refresh(inv)
    return inv


def resend_invitation(db: Session, current_user: Profile, invitation_id: str) -> InvitationCreateResponse:
    inv = _resolve_invitation(db, invitation_id=invitation_id)
    if inv.inviter_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the sender can resend this invitation.")
    if inv.invitation_status not in ("pending", "expired"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending or expired invitations can be resent.",
        )

    raw_token = secrets.token_urlsafe(32)
    inv.invitation_token_hash = hash_invite_token(raw_token)
    inv.invitation_status = "pending"
    inv.expires_at = datetime.now(timezone.utc) + timedelta(days=7)

    target_user = _find_profile_by_contact(db, email=inv.invitee_email, phone=inv.invitee_phone)
    if target_user and not inv.invitee_user_id:
        inv.invitee_user_id = target_user.id

    invite_path, invite_url, email_status, email_detail, sms_status, sms_detail = _dispatch_invitation_channels(
        db, inv=inv, inviter=current_user, raw_token=raw_token, target_user=target_user
    )
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=inv.patient_id,
            action="invitation_resent",
            target_type="invitation",
            target_id=inv.id,
        )
    )
    db.commit()
    db.refresh(inv)

    return InvitationCreateResponse(
        ok=True,
        invitation=to_invitation_schema(inv),
        existing_account=bool(target_user),
        invite_token=raw_token,
        invite_path=invite_path,
        invite_url=invite_url,
        email_sent=email_status == "delivered",
        email_status=email_status or "not_configured",
        email_detail=email_detail,
        sms_status=sms_status,
        sms_detail=sms_detail,
    )


def list_user_invitations(db: Session, current_user: Profile) -> dict:
    _expire_stale_invitations(db)
    db.commit()

    outgoing = (
        db.query(CaregiverInvitation)
        .filter(CaregiverInvitation.inviter_user_id == current_user.id)
        .order_by(CaregiverInvitation.created_at.desc())
        .all()
    )

    user_email = (current_user.email or "").strip().lower()
    user_phone = _norm_phone(current_user.phone)
    incoming_filters = [CaregiverInvitation.invitee_user_id == current_user.id]
    if user_email:
        incoming_filters.append(func.lower(CaregiverInvitation.invitee_email) == user_email)

    candidates = (
        db.query(CaregiverInvitation)
        .filter(CaregiverInvitation.inviter_user_id != current_user.id)
        .filter(
            or_(*incoming_filters)
            if not user_phone
            else or_(*incoming_filters, CaregiverInvitation.invitee_phone.isnot(None))
        )
        .order_by(CaregiverInvitation.created_at.desc())
        .all()
    )
    incoming = [c for c in candidates if _matches_recipient(c, current_user)]

    return {
        "incoming": [to_invitation_schema(i) for i in incoming],
        "outgoing": [to_invitation_schema(o) for o in outgoing],
    }

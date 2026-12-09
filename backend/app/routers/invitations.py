from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import ALL_CAREGIVER_PERMISSIONS, PERMISSION_METADATA, RELATIONSHIP_OPTIONS
from app.core.security import get_current_user
from app.models.user import Profile
from app.schemas.caregiver import CaregiverAssignmentSchema
from app.schemas.invitation import (
    CaregiverInvitationSchema,
    InvitationCreateRequest,
    InvitationCreateResponse,
    InvitationPreviewResponse,
    InvitationTokenActionRequest,
)
from app.services.invitation_service import (
    accept_invitation,
    cancel_invitation,
    create_invitation,
    list_user_invitations,
    preview_invitation_by_token,
    reject_invitation,
    resend_invitation,
    to_invitation_schema,
)

router = APIRouter(prefix="/invitations", tags=["Invitations"])


@router.get("/meta")
def get_invitation_metadata():
    return {
        "permissions": [
            {"key": k, **PERMISSION_METADATA[k]} for k in ALL_CAREGIVER_PERMISSIONS
        ],
        "relationships": list(RELATIONSHIP_OPTIONS),
    }


@router.get("")
def list_my_invitations(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_user_invitations(db, current_user)


@router.post("", response_model=InvitationCreateResponse, status_code=status.HTTP_201_CREATED)
def create_new_invitation(
    payload: InvitationCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return create_invitation(
        db,
        inviter=current_user,
        direction=payload.direction,
        invitee_name=payload.invitee_name,
        invitee_email=str(payload.invitee_email) if payload.invitee_email else None,
        invitee_phone=payload.invitee_phone,
        relationship=payload.relationship,
        requested_permissions=payload.requested_permissions,
        can_manage_stock=payload.can_manage_stock,
        message=payload.message,
        expires_in_days=payload.expires_in_days,
    )


@router.get("/preview", response_model=InvitationPreviewResponse)
def preview_invitation(
    token: str = Query(..., min_length=10),
    db: Session = Depends(get_db),
):
    return preview_invitation_by_token(db, token)


@router.post("/accept")
def accept_invitation_by_token(
    payload: InvitationTokenActionRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv, assignment = accept_invitation(db, current_user, raw_token=payload.token)
    return {
        "ok": True,
        "invitation": to_invitation_schema(inv),
        "assignment": CaregiverAssignmentSchema.model_validate(assignment),
    }


@router.post("/reject")
def reject_invitation_by_token(
    payload: InvitationTokenActionRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = reject_invitation(db, current_user, raw_token=payload.token)
    return {"ok": True, "invitation": to_invitation_schema(inv)}


@router.post("/{invitation_id}/accept")
def accept_invitation_by_id(
    invitation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv, assignment = accept_invitation(db, current_user, invitation_id=invitation_id)
    return {
        "ok": True,
        "invitation": to_invitation_schema(inv),
        "assignment": CaregiverAssignmentSchema.model_validate(assignment),
    }


@router.post("/{invitation_id}/reject", response_model=CaregiverInvitationSchema)
def reject_invitation_by_id(
    invitation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = reject_invitation(db, current_user, invitation_id=invitation_id)
    return to_invitation_schema(inv)


@router.post("/{invitation_id}/cancel", response_model=CaregiverInvitationSchema)
def cancel_invitation_by_id(
    invitation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = cancel_invitation(db, current_user, invitation_id)
    return to_invitation_schema(inv)


@router.post("/{invitation_id}/resend", response_model=InvitationCreateResponse)
def resend_invitation_by_id(
    invitation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return resend_invitation(db, current_user, invitation_id)

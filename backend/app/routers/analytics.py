from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.user import Profile
from app.schemas.medication import AssistantChatRequest
from app.services.ai_service import ask_health_assistant

router = APIRouter(prefix="/analytics", tags=["Analytics & Assistant"])


@router.post("/assistant")
def assistant_chat(
    payload: AssistantChatRequest,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    res = ask_health_assistant(
        db,
        current_user.id,
        [m.model_dump() for m in payload.messages],
    )
    if "error" in res and res["error"]:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=res["error"])
    return res

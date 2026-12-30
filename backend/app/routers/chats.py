from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.user import Profile
from app.services.chat_history import history_path, read_chats, update_chats

router = APIRouter(prefix="/assistant/chats", tags=["Conversations"])
ChatRole = Literal["patient", "caregiver"]
member = require_roles("patient", "caregiver")


class RenameChat(BaseModel):
    title: str = Field(min_length=1, max_length=80)


@router.get("/{role}")
def list_chats(role: ChatRole, response: Response, user: Profile = Depends(member), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return read_chats(history_path(db, user, role))


@router.patch("/{role}/{chat_id}")
def rename_chat(role: ChatRole, chat_id: UUID, payload: RenameChat,
                user: Profile = Depends(member), db: Session = Depends(get_db)):
    if not payload.title.strip():
        raise HTTPException(422, "Enter a chat title.")
    update_chats(db, user, history_path(db, user, role), chat_id, title=payload.title.strip())
    return {"ok": True}


@router.delete("/{role}/{chat_id}")
def delete_chat(role: ChatRole, chat_id: UUID, user: Profile = Depends(member), db: Session = Depends(get_db)):
    update_chats(db, user, history_path(db, user, role), chat_id)
    return {"ok": True}

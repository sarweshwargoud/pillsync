"""Per-account conversation history. Clinical events remain in their own audit tables."""
import hashlib
import json
import logging
from contextlib import nullcontext
from datetime import datetime, timezone
from threading import RLock
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.user import CaregiverAssignment, Profile
from app.services.storage_service import read_upload, save_upload

logger = logging.getLogger(__name__)
_local_lock = RLock()


def history_path(db: Session, user: Profile, role: str) -> str:
    if role not in ("patient", "caregiver") or role not in user.role_names:
        raise HTTPException(403, "This conversation history is private.")
    scope = "personal"
    if role == "caregiver":
        # Revoke access to past summaries whenever assignments or permissions change.
        assignments = (
            db.query(CaregiverAssignment.id, CaregiverAssignment.updated_at)
            .filter(CaregiverAssignment.caregiver_id == user.id, CaregiverAssignment.status == "active")
            .order_by(CaregiverAssignment.id).all()
        )
        scope = hashlib.sha256(str([(str(i), t.isoformat()) for i, t in assignments]).encode()).hexdigest()
    return f"assistant-chats/{user.id}/{role}/{scope}.json"


def read_chats(path: str) -> list[dict]:
    try:
        raw = read_upload(path, strict=True)
        return json.loads(raw) if raw is not None else []
    except Exception:
        raise HTTPException(503, "Could not load chat history. Please try again.") from None


def update_chats(db: Session, user: Profile, path: str, chat_id: UUID, *, turn=None, title=None):
    # Serialize read-modify-write across Postgres workers, or within the local SQLite app.
    postgres = db.get_bind().dialect.name == "postgresql"
    with nullcontext() if postgres else _local_lock:
        if postgres:
            db.query(Profile.id).filter(Profile.id == user.id).with_for_update().one()
        try:
            chats = read_chats(path)
            chat = next((item for item in chats if item["id"] == str(chat_id)), None)
            if turn:
                if not chat:
                    chat = {"id": str(chat_id), "title": turn["question"][:80], "turns": []}
                else:
                    chats.remove(chat)
                chat["turns"].append(turn)
                chat["turns"] = chat["turns"][-50:]
                chat["updated"] = datetime.now(timezone.utc).isoformat()
                chats.insert(0, chat)
            elif not chat:
                raise HTTPException(404, "Chat not found.")
            elif title:
                chat["title"] = title
            else:
                chats.remove(chat)
            data = json.dumps(chats[:50], ensure_ascii=False).encode()
            save_upload(path, data, "application/json")
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(503, "Could not save chat history.") from None
        finally:
            # This helper runs only after the assistant has finished its own transaction.
            db.rollback()


def save_turn(db, user, path, chat_id, question, result, language):
    """A history outage must never trigger a retry of an already completed dose action."""
    if not chat_id:
        return None
    try:
        update_chats(db, user, path, chat_id, turn={
            "question": question, "reply": result["reply"], "language": language,
            "spoken_text": result.get("spoken_text") or result["reply"],
        })
        return True
    except Exception:
        logger.warning("Could not persist assistant conversation")
        return False

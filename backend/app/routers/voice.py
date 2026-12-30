from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.enhancements import VoiceInteraction
from app.models.user import Profile
from app.schemas.enhancements import VoiceInteractRequest, VoiceInteractResponse, VoiceInteractionSchema
from app.services.language_service import (
    get_language_service_status,
    synthesize_reply,
    transcribe_audio_bhashini,
)
from app.services.chat_history import history_path, save_turn
from app.services.voice_service import process_voice_interaction

router = APIRouter(tags=["Voice & Languages"])


class AsrRequest(BaseModel):
    audio_base64: str = Field(min_length=4)
    language: str = "te"


class TtsRequest(BaseModel):
    elevenlabs: bool = False
    text: str = Field(min_length=1, max_length=2000)
    language: str = "en"


@router.get("/languages")
def list_languages():
    return get_language_service_status()


@router.post("/voice/asr")
def voice_asr(
    payload: AsrRequest,
    _current_user: Profile = Depends(require_roles("patient", "caregiver")),
):
    return transcribe_audio_bhashini(payload.audio_base64, payload.language)


@router.post("/voice/tts")
def voice_tts(
    payload: TtsRequest,
    _current_user: Profile = Depends(require_roles("patient", "caregiver")),
):
    return synthesize_reply(payload.text, payload.language, elevenlabs=payload.elevenlabs)


@router.post("/voice/interact", response_model=VoiceInteractResponse)
def voice_interact(
    payload: VoiceInteractRequest,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    path = history_path(db, current_user, "patient")
    result = process_voice_interaction(
        db,
        patient=current_user,
        transcript=payload.transcript,
        previous_questions=payload.previous_questions,
        language=payload.language,
        confirm_action=payload.confirm_action,
        target_medication_id=payload.target_medication_id,
        target_scheduled_for=payload.target_scheduled_for,
    )
    result.chat_saved = save_turn(db, current_user, path, payload.chat_id, payload.transcript,
                                  result.model_dump(), result.language)
    return result


@router.get("/voice/history", response_model=list[VoiceInteractionSchema])
def voice_history(
    limit: int = 30,
    current_user: Profile = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(VoiceInteraction)
        .filter(VoiceInteraction.patient_id == current_user.id)
        .order_by(VoiceInteraction.created_at.desc())
        .limit(min(limit, 100))
        .all()
    )
    return [VoiceInteractionSchema.model_validate(r) for r in rows]

import base64
import json
import logging
import time
from typing import Any, Optional

from app.core.config import settings

logger = logging.getLogger("pillsync.gemini")
_MODEL_COOLDOWN_UNTIL: dict[str, float] = {}


def _get_client():
    from google import genai

    return genai.Client(
        api_key=settings.GEMINI_API_KEY,
        http_options={"retry_options": {"attempts": 1}, "timeout": 30000},
    )


def _model_candidates() -> list[str]:
    models = [
        settings.GEMINI_MODEL or "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-4-hydrogen",
    ]
    now = time.monotonic()
    seen: list[str] = []
    for m in models:
        if m and m not in seen:
            seen.append(m)
    active = [m for m in seen if _MODEL_COOLDOWN_UNTIL.get(m, 0.0) <= now]
    return active or seen


def _is_transient_unavailable(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(
        k in msg
        for k in (
            "503",
            "502",
            "504",
            "429",
            "service_unavailable",
            "too_many_requests",
            "rate limit",
            "high demand",
            "timed out",
            "timeout",
            "deadline",
        )
    )


def _create_interaction(client, base_kwargs: dict[str, Any]):
    last_exc: Optional[Exception] = None
    for model_name in _model_candidates():
        try:
            return client.interactions.create(model=model_name, timeout=25.0, **base_kwargs)
        except Exception as exc:
            last_exc = exc
            if not _is_transient_unavailable(exc):
                raise
            msg_low = str(exc).lower()
            cooldown_sec = 600.0 if ("429" in msg_low or "rate limit" in msg_low) else 60.0
            _MODEL_COOLDOWN_UNTIL[model_name] = time.monotonic() + cooldown_sec
            logger.info("Gemini model %s unavailable (%s); trying fallback", model_name, exc)
    assert last_exc is not None
    raise last_exc


def _format_error(exc: Exception) -> str:
    msg = str(exc)
    if "403" in msg or "PERMISSION_DENIED" in msg or "ACCESS_DENIED" in msg:
        return (
            "Gemini API returned 403 PERMISSION_DENIED for the configured GEMINI_API_KEY. "
            "Enable the Generative Language API (generativelanguage.googleapis.com) or remove key restrictions for this key."
        )
    return f"Gemini request failed: {msg}"


def generate_text(
    input_data: Any,
    *,
    system_instruction: Optional[str] = None,
    max_output_tokens: int = 1024,
) -> tuple[Optional[str], Optional[str]]:
    """Run text/multimodal generation via the official google-genai Interactions API."""
    if not settings.gemini_configured:
        return None, "GEMINI_API_KEY is not configured."
    try:
        client = _get_client()
        kwargs: dict[str, Any] = {
            "input": input_data,
            "store": False,
            "generation_config": {"max_output_tokens": max_output_tokens},
        }
        if system_instruction:
            kwargs["system_instruction"] = system_instruction
        interaction = _create_interaction(client, kwargs)
        text = (interaction.output_text or "").strip()
        if not text:
            return None, "Gemini returned an empty response."
        return text, None
    except Exception as exc:
        logger.warning("Gemini generate_text failed: %s", exc)
        return None, _format_error(exc)


def generate_structured_json(
    input_data: Any,
    schema: dict[str, Any],
    *,
    system_instruction: Optional[str] = None,
    max_output_tokens: int = 2048,
) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    """Run structured JSON generation via the official google-genai Interactions API."""
    if not settings.gemini_configured:
        return None, "GEMINI_API_KEY is not configured."
    try:
        client = _get_client()
        kwargs: dict[str, Any] = {
            "input": input_data,
            "store": False,
            "generation_config": {"max_output_tokens": max_output_tokens},
            "response_format": {
                "type": "text",
                "mime_type": "application/json",
                "schema": schema,
            },
        }
        if system_instruction:
            kwargs["system_instruction"] = system_instruction
        interaction = _create_interaction(client, kwargs)
        raw = (interaction.output_text or "").strip()
        if not raw:
            return None, "Gemini returned an empty structured response."
        return json.loads(raw), None
    except Exception as exc:
        logger.warning("Gemini structured output failed: %s", exc)
        return None, _format_error(exc)


def _prepare_inline_image(file_bytes: bytes, mime_type: str) -> tuple[bytes, str]:
    """Resize oversized prescription images to keep multimodal Gemini calls fast and reliable."""
    try:
        import io
        from PIL import Image, ImageOps

        with Image.open(io.BytesIO(file_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if max(img.size) > 1280 or len(file_bytes) > 350_000:
                img.thumbnail((1280, 1280))
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                buf = io.BytesIO()
                img.save(buf, format="JPEG", quality=88, optimize=True)
                return buf.getvalue(), "image/jpeg"
    except Exception:
        pass
    return file_bytes, mime_type


def extract_prescription_multimodal(
    file_bytes: bytes,
    mime_type: str,
    raw_text: str,
    schema: dict[str, Any],
    prompt: str,
) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    """Send prescription image/PDF (plus optional OCR text) to Gemini for structured extraction."""
    if not settings.gemini_configured:
        return None, "GEMINI_API_KEY is not configured."

    parts: list[dict[str, Any]] = [
        {
            "type": "text",
            "text": prompt + (f"\n\nOCR TEXT HINT:\n{raw_text}" if raw_text.strip() else ""),
        }
    ]
    if file_bytes:
        if mime_type == "application/pdf":
            b64 = base64.b64encode(file_bytes).decode("utf-8")
            parts.append({"type": "document", "data": b64, "mime_type": "application/pdf"})
        elif mime_type.startswith("image/"):
            opt_bytes, opt_mime = _prepare_inline_image(file_bytes, mime_type)
            b64 = base64.b64encode(opt_bytes).decode("utf-8")
            parts.append({"type": "image", "data": b64, "mime_type": opt_mime})

    return generate_structured_json(parts, schema)

import io
import json
import logging
import re
import shutil
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Optional

from PIL import Image, ImageFilter, ImageOps
from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.gemini_service import extract_prescription_multimodal

logger = logging.getLogger(__name__)


class _ExtractedMedicineSchema(BaseModel):
    name: str
    dosage: str = ""
    dose_quantity: Optional[float] = None
    quantity: Optional[float] = None
    frequency: Literal[
        "once_daily",
        "twice_daily",
        "three_times_daily",
        "four_times_daily",
        "weekly",
        "as_needed",
        "custom",
        "unknown",
    ] = "unknown"
    times_per_day: Optional[int] = None
    duration_days: Optional[int] = None
    food_instructions: Literal[
        "before_food",
        "after_food",
        "with_food",
        "empty_stomach",
        "any",
        "unknown",
    ] = "unknown"
    instructions: str = ""
    uncertain_fields: list[str] = Field(default_factory=list)


class _PrescriptionExtractionSchema(BaseModel):
    is_prescription: bool
    legibility: Literal["clear", "partly_unclear", "unreadable"] = "clear"
    prescriber: Optional[str] = None
    prescription_date: Optional[str] = None
    patient_name: Optional[str] = None
    raw_text: str = ""
    medicines: list[_ExtractedMedicineSchema] = Field(default_factory=list)

FREQS = [
    "once_daily",
    "twice_daily",
    "three_times_daily",
    "four_times_daily",
    "weekly",
    "as_needed",
    "custom",
    "unknown",
]
FOODS = ["before_food", "after_food", "with_food", "empty_stomach", "any", "unknown"]

_STRENGTH_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units|%)\b", re.IGNORECASE)
_QTY_RE = re.compile(r"(?:qty|quantity|disp(?:ense)?|#|:)\s*(\d+)\b|\b(\d+)\s*(?:tablets?|tabs?|capsules?|caps?|pills?|sachets?)\b", re.IGNORECASE)
_DURATION_RE = re.compile(r"\b(?:for\s+)?(\d+)\s*(?:days?|d)\b", re.IGNORECASE)
_DOSE_QTY_RE = re.compile(r"\b(?:take\s+)?(\d+(?:\.\d+)?)\s*(?:tablet|tab|capsule|cap|ml|drop|puff|sachet)s?\b", re.IGNORECASE)

_FREQ_PATTERNS: list[tuple[re.Pattern, str, Optional[int]]] = [
    (re.compile(r"\b(once\s+daily|od|qd|every\s+day|daily)\b", re.I), "once_daily", 1),
    (re.compile(r"\b(twice\s+daily|bd|bid|two\s+times\s+(?:a|per)\s+day)\b", re.I), "twice_daily", 2),
    (re.compile(r"\b(three\s+times\s+(?:a|per)\s+day|tds|tid|thrice\s+daily)\b", re.I), "three_times_daily", 3),
    (re.compile(r"\b(four\s+times\s+(?:a|per)\s+day|qid)\b", re.I), "four_times_daily", 4),
    (re.compile(r"\b(weekly|once\s+a\s+week)\b", re.I), "weekly", 1),
    (re.compile(r"\b(prn|as\s+needed|when\s+required)\b", re.I), "as_needed", None),
]

_FOOD_PATTERNS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\b(before\s+(?:food|meals?)|ac)\b", re.I), "before_food"),
    (re.compile(r"\b(after\s+(?:food|meals?)|pc)\b", re.I), "after_food"),
    (re.compile(r"\b(with\s+(?:food|meals?))\b", re.I), "with_food"),
    (re.compile(r"\b(empty\s+stomach)\b", re.I), "empty_stomach"),
]

_NON_MED_KEYWORDS = {
    "rx", "prescription", "patient", "doctor", "dr", "date", "clinic", "hospital",
    "pharmacy", "signature", "address", "phone", "diagnosis", "age", "name",
}


@lru_cache(maxsize=1)
def _load_spacy_nlp():
    try:
        import spacy

        try:
            nlp = spacy.load(settings.SPACY_MODEL)
        except Exception:
            nlp = spacy.blank("en")
        return nlp
    except Exception:
        return None


def clean_ocr_text(raw_text: str) -> str:
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in (raw_text or "").splitlines()]
    cleaned = "\n".join(ln for ln in lines if ln)
    return cleaned


def extract_text_with_tesseract(file_bytes: bytes, mime_type: str) -> str:
    """Extract text from an image or PDF using PyMuPDF + Pillow + Tesseract OCR."""
    images: list[Image.Image] = []
    if mime_type == "application/pdf":
        import pymupdf

        with pymupdf.open(stream=file_bytes, filetype="pdf") as doc:
            embedded = clean_ocr_text("\n".join(page.get_text("text") for page in doc))
            if len(embedded) > 20:
                return embedded
            for i in range(min(5, len(doc))):
                pix = doc[i].get_pixmap(dpi=220)
                images.append(Image.open(io.BytesIO(pix.tobytes("png"))))
    else:
        images.append(Image.open(io.BytesIO(file_bytes)))

    tesseract = settings.TESSERACT_CMD or shutil.which("tesseract")

    text_parts: list[str] = []
    for img in images[:5]:
        transposed = ImageOps.exif_transpose(img)
        gray = ImageOps.grayscale(transposed)
        gray = ImageOps.autocontrast(gray).filter(ImageFilter.SHARPEN)
        if tesseract:
            import pytesseract

            pytesseract.pytesseract.tesseract_cmd = tesseract
            txt = pytesseract.image_to_string(gray)
        else:
            # PyMuPDF includes the OCR engine on Windows. Only language data is needed.
            import pymupdf

            data = Path(sys.prefix) / "share" / "tessdata"
            rgb = gray.convert("RGB")
            pix = pymupdf.Pixmap(pymupdf.csRGB, rgb.width, rgb.height, rgb.tobytes(), False)
            ocr = pix.pdfocr_tobytes(tessdata=str(data) if (data / "eng.traineddata").exists() else None)
            with pymupdf.open(stream=ocr, filetype="pdf") as doc:
                txt = doc[0].get_text("text")
        if txt:
            text_parts.append(txt)

    return clean_ocr_text("\n".join(text_parts))


def parse_prescription_text_spacy(raw_text: str) -> dict[str, Any]:
    """Use spaCy NLP + clinical regex rules to parse cleaned OCR text into structured medicines."""
    cleaned = clean_ocr_text(raw_text)
    nlp = _load_spacy_nlp()

    prescriber: Optional[str] = None
    patient_name: Optional[str] = None
    prescription_date: Optional[str] = None

    if nlp is not None and cleaned:
        doc = nlp(cleaned)
        for ent in getattr(doc, "ents", []):
            if ent.label_ == "PERSON" and not prescriber:
                prescriber = ent.text.strip()
            elif ent.label_ == "DATE" and not prescription_date:
                prescription_date = ent.text.strip()

    for line in cleaned.splitlines():
        if not prescriber and re.search(r"\bDr\.?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)", line):
            m = re.search(r"\b(Dr\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)", line)
            if m:
                prescriber = m.group(1).strip()
        if not patient_name:
            m = re.search(r"(?:Patient(?:\s+Name)?)\s*[:\-]\s*(.+)", line, re.I)
            if m:
                patient_name = m.group(1).strip()[:80]
        if not prescription_date:
            m = re.search(r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b", line)
            if m:
                prescription_date = m.group(1)

    medicines: list[dict[str, Any]] = []
    for line in cleaned.splitlines():
        low = line.lower()
        strength_m = _STRENGTH_RE.search(line)
        freq_match = next(((pat, val, tpd) for pat, val, tpd in _FREQ_PATTERNS if pat.search(line)), None)
        food_match = next(((pat, val) for pat, val in _FOOD_PATTERNS if pat.search(line)), None)

        # Heuristic: a medication line has a dosage strength or frequency cue and isn't purely a header
        stripped_low = re.sub(r"^\s*rx[\s:.\-]*", "", low.strip())
        first_word = re.split(r"[\s:,-]+", stripped_low)[0] if stripped_low else ""
        if first_word in _NON_MED_KEYWORDS and not strength_m:
            continue
        if not strength_m and not freq_match:
            continue

        dosage = f"{strength_m.group(1)} {strength_m.group(2)}" if strength_m else ""
        # Extract candidate medicine name preceding strength or frequency
        cutoff = strength_m.start() if strength_m else (freq_match[0].search(line).start() if freq_match else len(line))
        name_part = re.sub(r"^\s*(?:\d+[.)]|rx|tab\.?|cap\.?|syrup)\s*", "", line[:cutoff], flags=re.I).strip(" -:,.")
        if not name_part:
            name_part = re.sub(r"^\s*(?:\d+[.)]|rx)\s*", "", line.split(",")[0], flags=re.I).strip()

        dose_qty_m = _DOSE_QTY_RE.search(line)
        dose_qty = float(dose_qty_m.group(1)) if dose_qty_m else None

        qty_m = _QTY_RE.search(line)
        qty = float(qty_m.group(1) or qty_m.group(2)) if qty_m else None

        dur_m = _DURATION_RE.search(line)
        duration_days = int(dur_m.group(1)) if dur_m else None

        frequency = freq_match[1] if freq_match else "unknown"
        times_per_day = freq_match[2] if freq_match else None
        food_instructions = food_match[1] if food_match else "unknown"

        uncertain: list[str] = []
        if not name_part or len(name_part) < 2:
            uncertain.append("name")
        if not dosage:
            uncertain.append("dosage")
        if dose_qty is None:
            uncertain.append("dose_quantity")
        if qty is None:
            uncertain.append("quantity")
        if frequency == "unknown":
            uncertain.append("frequency")
        if duration_days is None:
            uncertain.append("duration")
        if food_instructions == "unknown":
            uncertain.append("food_instructions")

        confidence = round(max(0.25, 1.0 - (len(uncertain) * 0.12)), 2)

        medicines.append(
            {
                "name": name_part[:100] or "Unnamed medicine",
                "dosage": dosage,
                "dose_quantity": dose_qty,
                "quantity": qty,
                "frequency": frequency,
                "times_per_day": times_per_day,
                "duration_days": duration_days,
                "food_instructions": food_instructions,
                "instructions": line[:200],
                "uncertain_fields": uncertain,
                "confidence": confidence,
            }
        )

    is_rx = bool(medicines) or any(k in cleaned.lower() for k in ("rx", "prescription", "tablet", "capsule", "mg", "daily"))
    legibility = "clear" if medicines and all(len(m["uncertain_fields"]) <= 2 for m in medicines) else ("partly_unclear" if cleaned else "unreadable")

    return {
        "is_prescription": is_rx,
        "legibility": legibility,
        "prescriber": prescriber,
        "prescription_date": prescription_date,
        "patient_name": patient_name,
        "raw_text": cleaned,
        "medicines": medicines,
    }


def _refine_with_gemini(file_bytes: bytes, mime_type: str, raw_text: str) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    if not settings.gemini_configured:
        return None, None
    prompt = (
        "Extract prescription details from this medical prescription image/document into strict JSON matching the schema. "
        "Set is_prescription=false if the file is not a prescription or medicine label. "
        "Never invent unclear values; put uncertain fields in uncertain_fields."
    )
    refined, err = extract_prescription_multimodal(
        file_bytes=file_bytes,
        mime_type=mime_type,
        raw_text=raw_text,
        schema=_PrescriptionExtractionSchema.model_json_schema(),
        prompt=prompt,
    )
    if refined and isinstance(refined.get("medicines"), list):
        if raw_text and not refined.get("raw_text"):
            refined["raw_text"] = raw_text
        return refined, None
    return None, err


def _refine_with_openai(raw_text: str) -> Optional[dict[str, Any]]:
    if not settings.OPENAI_API_KEY or not raw_text.strip():
        return None
    try:
        from openai import OpenAI

        client = OpenAI(api_key=settings.OPENAI_API_KEY)
        prompt = (
            "Extract prescription details from this OCR text into strict JSON with keys: "
            "is_prescription (bool), legibility ('clear'|'partly_unclear'|'unreadable'), "
            "prescriber (str|null), prescription_date (str|null), patient_name (str|null), "
            "raw_text (str), medicines (list of {name, dosage, dose_quantity, quantity, frequency, "
            "times_per_day, duration_days, food_instructions, instructions, uncertain_fields}). "
            "Never invent unclear values; put uncertain fields in uncertain_fields.\n\nOCR TEXT:\n" + raw_text
        )
        resp = client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            temperature=0,
        )
        content = resp.choices[0].message.content
        if content:
            return json.loads(content)
    except Exception as exc:
        logger.warning("OpenAI OCR refinement skipped: %s", exc)
    return None


def recognize_prescription_bytes(file_bytes: bytes, mime_type: str) -> dict[str, Any]:
    raw_text = ""
    try:
        raw_text = extract_text_with_tesseract(file_bytes, mime_type)
    except Exception as exc:
        logger.warning("Tesseract OCR skipped: %s", exc)
        if not settings.gemini_configured:
            raise

    gemini_res, gemini_err = _refine_with_gemini(file_bytes, mime_type, raw_text)
    if gemini_res:
        return gemini_res

    if not raw_text.strip():
        if gemini_err:
            raise RuntimeError(gemini_err)
        return {
            "is_prescription": False,
            "legibility": "unreadable",
            "prescriber": None,
            "prescription_date": None,
            "patient_name": None,
            "raw_text": "",
            "medicines": [],
        }

    refined = _refine_with_openai(raw_text)
    if refined and isinstance(refined.get("medicines"), list):
        refined.setdefault("raw_text", raw_text)
        return refined

    return parse_prescription_text_spacy(raw_text)

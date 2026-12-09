import logging
from pathlib import Path
from typing import Optional
from urllib.parse import quote

import httpx

from app.core.config import settings

logger = logging.getLogger("pillsync.storage")


def _headers(extra: Optional[dict] = None) -> dict:
    hdrs = {
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
    }
    if extra:
        hdrs.update(extra)
    return hdrs


def _encode_rel_path(rel_path: str) -> str:
    clean = rel_path.lstrip("/").replace("\\", "/")
    return "/".join(quote(part, safe="") for part in clean.split("/"))


def ensure_storage_bucket() -> None:
    """Create the private Supabase Storage bucket if it does not yet exist."""
    if not settings.supabase_configured:
        return
    base = settings.SUPABASE_URL.rstrip("/")
    bucket = settings.SUPABASE_STORAGE_BUCKET
    try:
        with httpx.Client(timeout=10.0) as client:
            res = client.get(f"{base}/storage/v1/bucket/{bucket}", headers=_headers())
            if res.status_code == 200:
                return
            client.post(
                f"{base}/storage/v1/bucket",
                headers=_headers({"Content-Type": "application/json"}),
                json={"id": bucket, "name": bucket, "public": False},
            )
    except Exception as exc:
        logger.warning("Could not ensure Supabase Storage bucket %s: %s", bucket, exc)


def save_upload(rel_path: str, contents: bytes, content_type: str = "application/octet-stream") -> None:
    """Persist upload bytes to Supabase Storage when configured, plus local fallback cache."""
    base_dir = Path(settings.UPLOAD_DIR).resolve()
    dest = (base_dir / rel_path).resolve()
    if str(dest).startswith(str(base_dir)):
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(contents)

    if settings.supabase_configured:
        base = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        encoded = _encode_rel_path(rel_path)
        try:
            with httpx.Client(timeout=20.0) as client:
                res = client.post(
                    f"{base}/storage/v1/object/{bucket}/{encoded}",
                    headers=_headers({"Content-Type": content_type, "x-upsert": "true"}),
                    content=contents,
                )
                if res.status_code >= 400:
                    logger.warning("Supabase Storage upload returned %s: %s", res.status_code, res.text)
        except Exception as exc:
            logger.warning("Supabase Storage upload error for %s: %s", rel_path, exc)


def read_upload(rel_path: str) -> Optional[bytes]:
    """Fetch upload bytes from local cache or Supabase Storage."""
    base_dir = Path(settings.UPLOAD_DIR).resolve()
    target = (base_dir / rel_path).resolve()
    if not str(target).startswith(str(base_dir)):
        return None
    if target.exists():
        return target.read_bytes()

    if settings.supabase_configured:
        base = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        encoded = _encode_rel_path(rel_path)
        try:
            with httpx.Client(timeout=20.0) as client:
                res = client.get(
                    f"{base}/storage/v1/object/authenticated/{bucket}/{encoded}",
                    headers=_headers(),
                )
                if res.status_code == 200:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(res.content)
                    return res.content
        except Exception as exc:
            logger.warning("Supabase Storage read error for %s: %s", rel_path, exc)
    return None


def delete_upload(rel_path: str) -> None:
    """Remove upload bytes from local cache and Supabase Storage."""
    base_dir = Path(settings.UPLOAD_DIR).resolve()
    target = (base_dir / rel_path).resolve()
    if str(target).startswith(str(base_dir)) and target.exists():
        target.unlink(missing_ok=True)

    if settings.supabase_configured:
        base = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        encoded = _encode_rel_path(rel_path)
        try:
            with httpx.Client(timeout=10.0) as client:
                client.delete(
                    f"{base}/storage/v1/object/{bucket}/{encoded}",
                    headers=_headers(),
                )
        except Exception as exc:
            logger.warning("Supabase Storage delete error for %s: %s", rel_path, exc)

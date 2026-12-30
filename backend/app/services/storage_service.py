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
    if not rel_path or any(part in ("", ".", "..") or ":" in part for part in rel_path.split("/")) or "\\" in rel_path:
        raise ValueError("Invalid upload path")
    return "/".join(quote(part, safe="") for part in rel_path.split("/"))


def _upload_target(rel_path: str) -> Path:
    _encode_rel_path(rel_path)
    root = Path(settings.UPLOAD_DIR).resolve()
    target = (root / rel_path).resolve()
    if not target.is_relative_to(root):
        raise ValueError("Invalid upload path")
    return target


def ensure_storage_bucket() -> None:
    """Create the private Supabase Storage bucket if it does not yet exist."""
    if not settings.supabase_configured:
        return
    base = settings.SUPABASE_URL.rstrip("/")
    bucket = settings.SUPABASE_STORAGE_BUCKET
    with httpx.Client(timeout=10.0) as client:
        res = client.get(f"{base}/storage/v1/bucket/{bucket}", headers=_headers())
        if res.status_code == 404 or (res.status_code == 400 and res.json().get("message") == "Bucket not found"):
            res = client.post(
                f"{base}/storage/v1/bucket",
                headers=_headers(),
                json={"id": bucket, "name": bucket, "public": False},
            )
            res.raise_for_status()
            return
        res.raise_for_status()
        if res.json().get("public") is not False:
            raise RuntimeError("PillSync requires a private upload bucket.")


def save_upload(rel_path: str, contents: bytes, content_type: str = "application/octet-stream") -> None:
    """Require cloud persistence when configured. Use local storage in offline development."""
    dest = _upload_target(rel_path)
    if settings.supabase_configured:
        base = settings.SUPABASE_URL.rstrip("/")
        bucket = settings.SUPABASE_STORAGE_BUCKET
        encoded = _encode_rel_path(rel_path)
        with httpx.Client(timeout=20.0) as client:
            res = client.post(
                f"{base}/storage/v1/object/{bucket}/{encoded}",
                headers=_headers({"Content-Type": content_type, "x-upsert": "true"}),
                content=contents,
            )
            res.raise_for_status()
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(contents)


def read_upload(rel_path: str, *, strict: bool = False) -> Optional[bytes]:
    """Fetch upload bytes from local cache or Supabase Storage."""
    try:
        target = _upload_target(rel_path)
    except ValueError:
        return None
    if not settings.supabase_configured and target.exists():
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
                    return res.content
                if strict:
                    # Supabase may return HTTP 400 with an object-level 404.
                    if res.status_code == 404 or (res.status_code == 400 and str(res.json().get("statusCode")) == "404"):
                        return None
                    raise RuntimeError("Private storage unavailable")
        except Exception as exc:
            if strict:
                raise
            logger.warning("Supabase Storage read error for %s: %s", rel_path, exc)
    return None


def delete_upload(rel_path: str) -> None:
    """Remove upload bytes from local cache and Supabase Storage."""
    target = _upload_target(rel_path)
    if target.exists():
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

import logging
from pathlib import Path
from typing import Optional

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def upload_to_storage(local_path: Path, object_key: str, content_type: str) -> str:
    """Store uploaded file locally and return public URL path."""
    settings = get_settings()
    if settings.r2_public_url:
        return f"{settings.r2_public_url.rstrip('/')}/{object_key}"
    return f"/uploads/{local_path.name}"


def delete_local_upload(storage_path: Optional[str]) -> None:
    if not storage_path:
        return
    try:
        path = Path(storage_path)
        if path.exists() and path.is_file():
            path.unlink()
    except OSError as exc:
        logger.debug("Could not delete local file %s: %s", storage_path, exc)

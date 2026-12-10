import json
import re
from heapq import nlargest
from pathlib import Path
from typing import Literal, Optional

from app.core.config import get_settings
from app.core.security import get_current_user, rate_limit
from app.db.database import get_conn, new_uuid, now_iso
from app.services.matching import cosine_similarity
from app.services.storage import upload_to_storage
from app.services.vision import analyze_image_file
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

router = APIRouter(prefix="/images", tags=["Images"])

ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _validate_image(file: UploadFile, content: bytes) -> str:
    settings = get_settings()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded image is empty")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds 4 MB upload cap")
    suffix = Path(file.filename or "upload.jpg").suffix.lower()
    if suffix not in ALLOWED_EXTS:
        suffix = ".jpg" if (file.content_type or "").endswith("jpeg") else ".png"
    if suffix not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported image format (use JPEG, PNG, or WebP)")
    return suffix


@router.post("/upload", status_code=201)
async def upload_image(
    file: UploadFile = File(...),
    report_type: Literal["lost", "found"] = Form("lost"),
    hint_text: str = Form(""),
    caption: str = Form(""),
    use_cloud_vision: bool = Form(True),
    is_id_card: bool = Form(False),
    user: dict = Depends(get_current_user),
):
    rate_limit(f"upload:{user['id']}", max_requests=30, window_seconds=60)
    content = await file.read()
    suffix = _validate_image(file, content)
    settings = get_settings()

    img_id = new_uuid()
    safe_name = f"{img_id}{suffix}"
    dest = settings.upload_dir / safe_name
    dest.write_bytes(content)

    try:
        analysis = analyze_image_file(
            dest,
            hint_text=hint_text,
            use_cloud_vision=bool(use_cloud_vision and not is_id_card),
        )
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Invalid image file: {type(exc).__name__}") from exc

    public_url = upload_to_storage(dest, safe_name, file.content_type or "image/jpeg")
    ts = now_iso()
    clean_caption = re.sub(r"\s+", " ", caption.strip())[:120]

    with get_conn(write_lock=True) as conn:
        conn.execute(
            "INSERT INTO item_images VALUES (?, ?, NULL, NULL, ?, ?, 1, 0, ?, ?, ?, ?, ?, ?)",
            (
                img_id,
                report_type,
                str(dest),
                public_url,
                clean_caption,
                json.dumps(analysis["detected_objects"]),
                json.dumps(analysis["visual_attributes"]),
                ts,
                ts,
                user["id"],
            ),
        )
        conn.execute(
            "INSERT INTO image_embeddings VALUES (?, ?, ?, ?, ?, ?)",
            (new_uuid(), img_id, analysis["model_name"], json.dumps(analysis["embedding"]), ts, ts),
        )

    return {
        "image_id": img_id,
        "public_url": public_url,
        "caption": clean_caption,
        "detected_objects": analysis["detected_objects"],
        "visual_attributes": analysis["visual_attributes"],
        "embedding_dim": len(analysis["embedding"]),
    }


@router.post("/reverse-search")
async def reverse_image_search(
    file: UploadFile = File(...),
    target: Literal["lost", "found"] = Form("found"),
    campus_id: Optional[str] = Form(None),
    user: dict = Depends(get_current_user),
):
    rate_limit(f"reverse-search:{user['id']}", max_requests=25, window_seconds=60)
    content = await file.read()
    suffix = _validate_image(file, content)
    settings = get_settings()

    tmp_path = settings.upload_dir / f"tmp_search_{new_uuid()}{suffix}"
    tmp_path.write_bytes(content)
    try:
        query_analysis = analyze_image_file(tmp_path, use_cloud_vision=False)
    finally:
        tmp_path.unlink(missing_ok=True)

    query_emb = query_analysis["embedding"]
    col = "found_report_id" if target == "found" else "lost_report_id"
    table = "found_reports" if target == "found" else "lost_reports"
    loc_col = "discovery_location" if target == "found" else "last_known_location"
    cat_col = "detected_category" if target == "found" else "category"

    with get_conn() as conn:
        params: list = []
        where_campus = ""
        if campus_id:
            where_campus = "AND rep.campus_id = ?"
            params.append(campus_id)
        rows = conn.execute(
            f"""
            SELECT rep.id AS report_id, rep.item_name, rep.{loc_col} AS location,
                   rep.{cat_col} AS category, rep.status, ii.public_url, ie.embedding
            FROM {table} rep
            JOIN item_images ii ON ii.{col} = rep.id
            JOIN image_embeddings ie ON ie.image_id = ii.id
            WHERE rep.status NOT IN ('Recovered', 'Closed') {where_campus}
            """,
            params,
        ).fetchall()

    best_by_report: dict[str, dict] = {}
    for row in rows:
        try:
            cand_emb = json.loads(row["embedding"])
        except Exception:
            continue
        sim = cosine_similarity(query_emb, cand_emb)
        rid = row["report_id"]
        if rid not in best_by_report or sim > best_by_report[rid]["visual_similarity"]:
            best_by_report[rid] = {
                "report_id": rid,
                "item_name": row["item_name"],
                "location": row["location"],
                "category": row["category"],
                "status": row["status"],
                "image_url": row["public_url"],
                "visual_similarity": sim,
            }

    top_results = nlargest(8, best_by_report.values(), key=lambda x: x["visual_similarity"])
    return {
        "query_attributes": query_analysis["visual_attributes"],
        "results": top_results,
    }

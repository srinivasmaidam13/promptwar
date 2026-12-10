import json
from typing import Literal, Optional

from app.agents.detective_graph import run_detective_investigation
from app.api.common import _audit, _is_admin, _load_report_images, _sanitize_found, _sanitize_lost
from app.core.security import get_current_user, get_optional_user, rate_limit
from app.db.database import get_conn, new_uuid, now_iso, report_transaction
from app.models.schemas import FoundReportCreate, LostReportCreate, WatchlistToggleRequest
from app.services.matching import description_similarity, parse_natural_language_query
from fastapi import APIRouter, Depends, HTTPException, Query, Request

router = APIRouter(prefix="/reports", tags=["Reports"])


def _attach_images(
    conn,
    report_type: Literal["lost", "found"],
    report_id: str,
    user_id: str,
    image_ids: list[str],
) -> None:
    if not image_ids:
        return
    col = "lost_report_id" if report_type == "lost" else "found_report_id"
    ts = now_iso()
    for idx, img_id in enumerate(image_ids[:4]):
        row = conn.execute(
            "SELECT id, uploaded_by, lost_report_id, found_report_id FROM item_images WHERE id = ?",
            (img_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Uploaded image {img_id} not found")
        if row["uploaded_by"] != user_id:
            raise HTTPException(status_code=403, detail="Cannot attach another user's uploaded image")
        if row["lost_report_id"] or row["found_report_id"]:
            raise HTTPException(status_code=409, detail="Image is already attached to another report")
        conn.execute(
            f"UPDATE item_images SET {col} = ?, is_primary = ?, gallery_order = ?, updated_at = ? WHERE id = ?",
            (report_id, 1 if idx == 0 else 0, idx, ts, img_id),
        )


def _resolve_campus_id(conn, provided: Optional[str], user: dict) -> Optional[str]:
    if provided:
        row = conn.execute("SELECT id FROM campuses WHERE id = ?", (provided,)).fetchone()
        if not row:
            raise HTTPException(status_code=400, detail="Invalid campus_id")
        return provided
    if user.get("campus_id"):
        return user["campus_id"]
    row = conn.execute("SELECT id FROM campuses ORDER BY created_at LIMIT 1").fetchone()
    return row["id"] if row else None


@router.post("/lost", status_code=201)
def create_lost_report(payload: LostReportCreate, request: Request, user: dict = Depends(get_current_user)):
    rate_limit(f"create-lost:{user['id']}", max_requests=15, window_seconds=60)
    rid = new_uuid()
    ts = now_iso()
    image_ids = list(dict.fromkeys([*( [payload.image_id] if payload.image_id else [] ), *payload.image_ids]))

    with report_transaction() as conn:
        campus_id = _resolve_campus_id(conn, payload.campus_id, user)
        conn.execute(
            """
            INSERT INTO lost_reports
            (id, user_id, campus_id, location_id, item_name, category, description,
             distinguishing_characteristics, private_verification_notes, last_known_location,
             latitude, longitude, lost_at, contact_preference, reward_pledge, watchlist_enabled,
             status, priority_score, is_suspicious, created_at, updated_at)
            VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reported', 0.5, 0, ?, ?)
            """,
            (
                rid,
                user["id"],
                campus_id,
                payload.item_name,
                payload.category,
                payload.description,
                payload.distinguishing_characteristics,
                payload.private_verification_notes,
                payload.last_known_location,
                payload.latitude,
                payload.longitude,
                payload.lost_at.isoformat(),
                payload.contact_preference,
                payload.reward_pledge,
                1 if payload.watchlist_enabled else 0,
                ts,
                ts,
            ),
        )
        _attach_images(conn, "lost", rid, user["id"], image_ids)
        report_row = dict(conn.execute("SELECT * FROM lost_reports WHERE id = ?", (rid,)).fetchone())
        _audit(conn, user["id"], "lost_report_created", "lost_report", rid, {"item_name": payload.item_name}, request.client.host if request.client else None)
        investigation = run_detective_investigation("lost", report_row)

    return {
        "report": _sanitize_lost(report_row, user),
        "investigation": {
            "investigation_id": investigation["investigation_id"],
            "context_summary": investigation["context_summary"],
            "top_match_id": investigation["top_match"].get("match_id") if investigation.get("top_match") else None,
            "top_score": investigation["top_match"]["overall_score"] if investigation.get("top_match") else None,
            "agent_trace": investigation["agent_trace"],
            "suspicious_flags": investigation["suspicious_flags"],
            "recovery_recommendation": investigation["recovery_recommendation"],
        },
    }


@router.post("/found", status_code=201)
def create_found_report(payload: FoundReportCreate, request: Request, user: dict = Depends(get_current_user)):
    rate_limit(f"create-found:{user['id']}", max_requests=15, window_seconds=60)
    rid = new_uuid()
    ts = now_iso()
    image_ids = list(dict.fromkeys([*( [payload.image_id] if payload.image_id else [] ), *payload.image_ids]))

    with report_transaction() as conn:
        campus_id = _resolve_campus_id(conn, payload.campus_id, user)
        conn.execute(
            """
            INSERT INTO found_reports
            (id, user_id, campus_id, location_id, item_name, detected_category, description,
             private_identifying_details, discovery_location, latitude, longitude, found_at,
             found_condition, custody_location, status, is_suspicious, created_at, updated_at)
            VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reported', 0, ?, ?)
            """,
            (
                rid,
                user["id"],
                campus_id,
                payload.item_name,
                payload.detected_category,
                payload.description,
                payload.private_identifying_details,
                payload.discovery_location,
                payload.latitude,
                payload.longitude,
                payload.found_at.isoformat(),
                payload.found_condition,
                payload.custody_location,
                ts,
                ts,
            ),
        )
        _attach_images(conn, "found", rid, user["id"], image_ids)
        # Award Good-Samaritan karma for reporting a found item
        conn.execute(
            "UPDATE profiles SET karma_points = karma_points + 15, updated_at = ? WHERE user_id = ?",
            (ts, user["id"]),
        )
        report_row = dict(conn.execute("SELECT * FROM found_reports WHERE id = ?", (rid,)).fetchone())
        _audit(conn, user["id"], "found_report_created", "found_report", rid, {"item_name": payload.item_name}, request.client.host if request.client else None)
        investigation = run_detective_investigation("found", report_row)

    return {
        "report": _sanitize_found(report_row, user),
        "investigation": {
            "investigation_id": investigation["investigation_id"],
            "context_summary": investigation["context_summary"],
            "top_match_id": investigation["top_match"].get("match_id") if investigation.get("top_match") else None,
            "top_score": investigation["top_match"]["overall_score"] if investigation.get("top_match") else None,
            "agent_trace": investigation["agent_trace"],
            "suspicious_flags": investigation["suspicious_flags"],
            "recovery_recommendation": investigation["recovery_recommendation"],
        },
    }


def _browse_reports(
    report_type: Literal["lost", "found"],
    q: str,
    category: str,
    campus_id: str,
    smart: bool,
    offset: int,
    limit: int,
    viewer: Optional[dict],
):
    table = "lost_reports" if report_type == "lost" else "found_reports"
    col = "lost_report_id" if report_type == "lost" else "found_report_id"
    cat_col = "category" if report_type == "lost" else "detected_category"
    loc_col = "last_known_location" if report_type == "lost" else "discovery_location"
    time_col = "lost_at" if report_type == "lost" else "found_at"
    sanitizer = _sanitize_lost if report_type == "lost" else _sanitize_found

    parsed_intent = parse_natural_language_query(q) if (smart and q.strip()) else None

    with get_conn() as conn:
        clauses = ["1=1"]
        params: list = []
        if campus_id:
            clauses.append("r.campus_id = ?")
            params.append(campus_id)
        if category:
            clauses.append(f"r.{cat_col} = ?")
            params.append(category)
        if parsed_intent and parsed_intent["cutoff_iso"]:
            clauses.append(f"datetime(r.{time_col}) >= datetime(?)")
            params.append(parsed_intent["cutoff_iso"])

        if q.strip() and not smart:
            like = f"%{q.strip()}%"
            clauses.append(f"(r.item_name LIKE ? OR r.description LIKE ? OR r.{loc_col} LIKE ?)")
            params.extend([like, like, like])

        rows = conn.execute(
            f"""
            SELECT r.*,
                   (SELECT public_url FROM item_images ii WHERE ii.{col} = r.id ORDER BY ii.is_primary DESC, ii.gallery_order ASC LIMIT 1) AS primary_image_url,
                   (SELECT COUNT(*) FROM item_images ii WHERE ii.{col} = r.id) AS image_count
            FROM {table} r
            WHERE {' AND '.join(clauses)}
            ORDER BY r.created_at DESC
            """,
            params,
        ).fetchall()

        results = []
        for row in rows:
            item = sanitizer(dict(row), viewer)
            if smart and q.strip() and parsed_intent:
                corpus = f"{item['item_name']} {item['description']} {item.get(loc_col, '')} {item.get(cat_col, '')}"
                score = description_similarity(q, corpus)
                if item.get(cat_col) in parsed_intent["categories"]:
                    score += 20.0
                for col_kw in parsed_intent["colors"]:
                    if col_kw in corpus.lower():
                        score += 12.0
                for loc_kw in parsed_intent["location_hints"]:
                    if loc_kw in corpus.lower():
                        score += 15.0
                if score < 18.0 and q.lower() not in corpus.lower():
                    continue
                item["relevance_score"] = round(min(100.0, score), 1)
            results.append(item)

    if smart and q.strip():
        results.sort(key=lambda x: x.get("relevance_score", 0.0), reverse=True)

    page = results[offset : offset + limit]
    next_offset = offset + limit if offset + limit < len(results) else None
    return {
        "items": page,
        "total": len(results),
        "next_offset": next_offset,
        "parsed_intent": {
            "categories": parsed_intent["categories"],
            "colors": parsed_intent["colors"],
            "location_hints": parsed_intent["location_hints"],
            "timeframe_label": parsed_intent["timeframe_label"],
        }
        if parsed_intent
        else None,
    }


@router.get("/lost")
def browse_lost_reports(
    request: Request,
    q: str = Query(default="", max_length=200),
    category: str = Query(default="", max_length=60),
    campus_id: str = Query(default="", max_length=80),
    smart: bool = Query(default=True),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=24, ge=1, le=60),
    viewer: Optional[dict] = Depends(get_optional_user),
):
    rate_limit(f"browse-lost:{request.client.host if request.client else 'unknown'}", max_requests=60, window_seconds=60)
    return _browse_reports("lost", q, category, campus_id, smart, offset, limit, viewer)


@router.get("/found")
def browse_found_reports(
    request: Request,
    q: str = Query(default="", max_length=200),
    category: str = Query(default="", max_length=60),
    campus_id: str = Query(default="", max_length=80),
    smart: bool = Query(default=True),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=24, ge=1, le=60),
    viewer: Optional[dict] = Depends(get_optional_user),
):
    rate_limit(f"browse-found:{request.client.host if request.client else 'unknown'}", max_requests=60, window_seconds=60)
    return _browse_reports("found", q, category, campus_id, smart, offset, limit, viewer)


@router.get("/my")
def my_reports(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        lost_rows = conn.execute(
            """
            SELECT r.*,
                   (SELECT public_url FROM item_images ii WHERE ii.lost_report_id = r.id ORDER BY ii.is_primary DESC, ii.gallery_order ASC LIMIT 1) AS primary_image_url,
                   (SELECT COUNT(*) FROM item_images ii WHERE ii.lost_report_id = r.id) AS image_count
            FROM lost_reports r WHERE r.user_id = ? ORDER BY r.created_at DESC
            """,
            (user["id"],),
        ).fetchall()
        found_rows = conn.execute(
            """
            SELECT r.*,
                   (SELECT public_url FROM item_images ii WHERE ii.found_report_id = r.id ORDER BY ii.is_primary DESC, ii.gallery_order ASC LIMIT 1) AS primary_image_url,
                   (SELECT COUNT(*) FROM item_images ii WHERE ii.found_report_id = r.id) AS image_count
            FROM found_reports r WHERE r.user_id = ? ORDER BY r.created_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return {
        "lost_reports": [dict(r) for r in lost_rows],
        "found_reports": [dict(r) for r in found_rows],
    }


@router.post("/lost/{report_id}/watchlist")
def toggle_watchlist(report_id: str, payload: WatchlistToggleRequest, user: dict = Depends(get_current_user)):
    with get_conn(write_lock=True) as conn:
        row = conn.execute("SELECT user_id FROM lost_reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lost report not found")
        if row["user_id"] != user["id"] and not _is_admin(user):
            raise HTTPException(status_code=403, detail="Not authorized")
        conn.execute(
            "UPDATE lost_reports SET watchlist_enabled = ?, updated_at = ? WHERE id = ?",
            (1 if payload.enabled else 0, now_iso(), report_id),
        )
    return {"report_id": report_id, "watchlist_enabled": payload.enabled}


@router.post("/{report_type}/{report_id}/reinvestigate")
def reinvestigate_report(
    report_type: Literal["lost", "found"],
    report_id: str,
    user: dict = Depends(get_current_user),
):
    rate_limit(f"reinvestigate:{user['id']}", max_requests=15, window_seconds=60)
    table = "lost_reports" if report_type == "lost" else "found_reports"
    with report_transaction() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Report not found")
        if row["user_id"] != user["id"] and not _is_admin(user):
            raise HTTPException(status_code=403, detail="Not authorized")
        report_dict = dict(row)
        investigation = run_detective_investigation(report_type, report_dict)
    return {
        "investigation_id": investigation["investigation_id"],
        "context_summary": investigation["context_summary"],
        "top_match_id": investigation["top_match"].get("match_id") if investigation.get("top_match") else None,
        "top_score": investigation["top_match"]["overall_score"] if investigation.get("top_match") else None,
        "agent_trace": investigation["agent_trace"],
    }

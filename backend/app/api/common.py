import json
from typing import Any, Dict, List, Optional

from app.db.database import new_uuid, now_iso
from fastapi import HTTPException, status


def _is_admin(user: Dict[str, Any]) -> bool:
    return user.get("role") in ("campus_admin", "super_admin")


def _scope_admin(conn, user: Dict[str, Any], target_campus_id: Optional[str]) -> None:
    if user.get("role") == "super_admin":
        return
    if user.get("role") == "campus_admin":
        if target_campus_id and user.get("campus_id") and target_campus_id != user.get("campus_id"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Campus Administrator can only manage cases within their assigned campus",
            )


def _audit(
    conn,
    actor_user_id: Optional[str],
    action: str,
    resource_type: str,
    resource_id: Optional[str],
    details: Dict[str, Any],
    ip_address: Optional[str] = None,
) -> None:
    ts = now_iso()
    conn.execute(
        "INSERT INTO audit_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            new_uuid(),
            actor_user_id,
            action,
            resource_type,
            resource_id,
            json.dumps(details),
            ip_address,
            ts,
            ts,
        ),
    )


def _load_report_images(conn, report_type: str, report_id: str) -> List[Dict[str, Any]]:
    col = "lost_report_id" if report_type == "lost" else "found_report_id"
    rows = conn.execute(
        f"""
        SELECT id, public_url, is_primary, gallery_order, caption, detected_objects, visual_attributes
        FROM item_images
        WHERE {col} = ?
        ORDER BY is_primary DESC, gallery_order ASC, created_at ASC
        """,
        (report_id,),
    ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        item["detected_objects"] = json.loads(item["detected_objects"] or "[]")
        item["visual_attributes"] = json.loads(item["visual_attributes"] or "{}")
        out.append(item)
    return out


def _sanitize_lost(row: Dict[str, Any], viewer: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    data = dict(row)
    is_owner = viewer and viewer["id"] == data["user_id"]
    is_admin = viewer and _is_admin(viewer)
    if not (is_owner or is_admin):
        data.pop("distinguishing_characteristics", None)
        data.pop("private_verification_notes", None)
        data.pop("contact_preference", None)
    return data


def _sanitize_found(row: Dict[str, Any], viewer: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    data = dict(row)
    is_finder = viewer and viewer["id"] == data["user_id"]
    is_admin = viewer and _is_admin(viewer)
    if not (is_finder or is_admin):
        data.pop("private_identifying_details", None)
        data.pop("custody_location", None)
    return data


def _assert_match_participant_or_admin(conn, match_id: str, user: Dict[str, Any]) -> Dict[str, Any]:
    row = conn.execute(
        """
        SELECT pm.*,
               lr.user_id AS lost_user_id, lr.campus_id AS lost_campus_id,
               fr.user_id AS found_user_id, fr.campus_id AS found_campus_id
        FROM potential_matches pm
        JOIN lost_reports lr ON lr.id = pm.lost_report_id
        JOIN found_reports fr ON fr.id = pm.found_report_id
        WHERE pm.id = ?
        """,
        (match_id,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Match not found")
    data = dict(row)
    if _is_admin(user):
        _scope_admin(conn, user, data["lost_campus_id"])
        return data
    if user["id"] not in (data["lost_user_id"], data["found_user_id"]):
        raise HTTPException(status_code=403, detail="Not authorized to access this case")
    return data

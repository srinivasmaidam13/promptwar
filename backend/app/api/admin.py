import json

from app.api.common import _audit
from app.core.security import require_admin, require_super_admin
from app.db.database import get_conn, now_iso
from app.models.schemas import SystemSettingsUpdate, UserRoleUpdateRequest
from app.services.matching import get_matching_config
from fastapi import APIRouter, Depends, HTTPException, Request

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get("/overview")
def admin_overview(admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        lost_count = conn.execute("SELECT COUNT(*) AS c FROM lost_reports").fetchone()["c"]
        found_count = conn.execute("SELECT COUNT(*) AS c FROM found_reports").fetchone()["c"]
        recovered_count = conn.execute("SELECT COUNT(*) AS c FROM recovery_records WHERE status = 'Recovered'").fetchone()["c"]
        flagged_matches = [
            dict(r)
            for r in conn.execute(
                """
                SELECT pm.*, lr.item_name AS lost_item_name, fr.item_name AS found_item_name
                FROM potential_matches pm
                JOIN lost_reports lr ON lr.id = pm.lost_report_id
                JOIN found_reports fr ON fr.id = pm.found_report_id
                WHERE pm.flagged_for_admin = 1 OR pm.status IN ('verification_submitted', 'disputed', 'awaiting_verification', 'verification_passed')
                ORDER BY pm.updated_at DESC
                """
            ).fetchall()
        ]
        lost_points = [
            {**dict(r), "type": "lost"}
            for r in conn.execute(
                "SELECT id, item_name AS label, category, latitude, longitude, status, created_at FROM lost_reports WHERE latitude IS NOT NULL AND longitude IS NOT NULL"
            ).fetchall()
        ]
        found_points = [
            {**dict(r), "type": "found"}
            for r in conn.execute(
                "SELECT id, item_name AS label, detected_category AS category, latitude, longitude, status, created_at FROM found_reports WHERE latitude IS NOT NULL AND longitude IS NOT NULL"
            ).fetchall()
        ]
        category_rows = conn.execute(
            "SELECT category, COUNT(*) AS total FROM lost_reports GROUP BY category ORDER BY total DESC"
        ).fetchall()
        audit_rows = [
            {**dict(r), "details": json.loads(r["details"] or "{}")}
            for r in conn.execute("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 25").fetchall()
        ]

    # Build simple hotspot density clusters around campus coordinates
    hotspots: dict[str, dict] = {}
    for pt in [*lost_points, *found_points]:
        key = f"{round(pt['latitude'], 3)}:{round(pt['longitude'], 3)}"
        entry = hotspots.setdefault(
            key,
            {"latitude": pt["latitude"], "longitude": pt["longitude"], "count": 0, "labels": []},
        )
        entry["count"] += 1
        if len(entry["labels"]) < 3:
            entry["labels"].append(pt["label"])

    recovery_rate = round((recovered_count / max(1, lost_count)) * 100.0, 1)

    return {
        "metrics": {
            "total_lost": lost_count,
            "total_found": found_count,
            "total_recovered": recovered_count,
            "recovery_rate_pct": recovery_rate,
            "pending_reviews": len(flagged_matches),
        },
        "review_queue": flagged_matches,
        "map_points": [*lost_points, *found_points],
        "hotspots": sorted(hotspots.values(), key=lambda h: h["count"], reverse=True),
        "category_breakdown": [dict(r) for r in category_rows],
        "recent_audit_logs": audit_rows,
    }


@router.get("/users")
def admin_list_users(admin: dict = Depends(require_admin)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT u.id, u.email, u.role, u.is_active, u.created_at,
                   p.full_name, p.department, p.campus_id, p.karma_points, p.verified_recoveries, p.trust_tier
            FROM users u
            LEFT JOIN profiles p ON p.user_id = u.id
            ORDER BY u.created_at ASC
            """
        ).fetchall()
    return {"users": [{**dict(r), "is_active": bool(r["is_active"])} for r in rows]}


@router.patch("/users/{user_id}")
def admin_update_user(
    user_id: str,
    payload: UserRoleUpdateRequest,
    request: Request,
    super_admin: dict = Depends(require_super_admin),
):
    ts = now_iso()
    with get_conn(write_lock=True) as conn:
        row = conn.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        if payload.is_active is not None:
            conn.execute(
                "UPDATE users SET role = ?, is_active = ?, updated_at = ? WHERE id = ?",
                (payload.role, 1 if payload.is_active else 0, ts, user_id),
            )
        else:
            conn.execute("UPDATE users SET role = ?, updated_at = ? WHERE id = ?", (payload.role, ts, user_id))
        _audit(conn, super_admin["id"], "user_role_updated", "user", user_id, payload.model_dump(), request.client.host if request.client else None)
    return {"user_id": user_id, **payload.model_dump()}


@router.get("/settings")
def get_system_settings():
    return {"matching_config": get_matching_config()}


@router.put("/settings")
def update_system_settings(
    payload: SystemSettingsUpdate,
    request: Request,
    super_admin: dict = Depends(require_super_admin),
):
    total_w = payload.weight_image + payload.weight_description + payload.weight_location + payload.weight_time + payload.weight_category
    if abs(total_w - 1.0) > 0.02:
        raise HTTPException(status_code=400, detail="Matching weights must sum to 1.00")
    if not (payload.threshold_weak <= payload.threshold_possible <= payload.threshold_strong):
        raise HTTPException(status_code=400, detail="Thresholds must satisfy weak <= possible <= strong")

    ts = now_iso()
    val = json.dumps(payload.model_dump())
    with get_conn(write_lock=True) as conn:
        conn.execute(
            """
            INSERT INTO system_settings (key, value, updated_at) VALUES ('matching_config', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (val, ts),
        )
        _audit(conn, super_admin["id"], "system_settings_updated", "system_settings", "matching_config", payload.model_dump(), request.client.host if request.client else None)
    return {"matching_config": payload.model_dump()}

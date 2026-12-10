import secrets

from app.api.common import _assert_match_participant_or_admin, _audit, _is_admin, _scope_admin
from app.core.security import get_current_user, require_admin
from app.db.database import get_conn, new_uuid, now_iso
from app.models.schemas import RecoveryConfirmRequest, RecoveryScheduleRequest
from app.services.notifications import case_notice
from fastapi import APIRouter, Depends, HTTPException, Request

router = APIRouter(prefix="/recovery", tags=["Recovery"])


@router.get("")
def list_recovery_records(user: dict = Depends(get_current_user)):
    is_adm = _is_admin(user)
    with get_conn() as conn:
        if is_adm:
            rows = conn.execute(
                """
                SELECT rr.*, lr.item_name AS lost_item_name, lr.user_id AS owner_user_id,
                       fr.item_name AS found_item_name, fr.user_id AS finder_user_id,
                       pm.overall_score
                FROM recovery_records rr
                JOIN lost_reports lr ON lr.id = rr.lost_report_id
                JOIN found_reports fr ON fr.id = rr.found_report_id
                JOIN potential_matches pm ON pm.id = rr.match_id
                ORDER BY rr.updated_at DESC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT rr.*, lr.item_name AS lost_item_name, lr.user_id AS owner_user_id,
                       fr.item_name AS found_item_name, fr.user_id AS finder_user_id,
                       pm.overall_score
                FROM recovery_records rr
                JOIN lost_reports lr ON lr.id = rr.lost_report_id
                JOIN found_reports fr ON fr.id = rr.found_report_id
                JOIN potential_matches pm ON pm.id = rr.match_id
                WHERE lr.user_id = ? OR fr.user_id = ?
                ORDER BY rr.updated_at DESC
                """,
                (user["id"], user["id"]),
            ).fetchall()

    items = []
    for r in rows:
        d = dict(r)
        is_owner = d["owner_user_id"] == user["id"]
        if not (is_adm or is_owner):
            d["handover_code"] = "PROTECTED"
            d["qr_token"] = "PROTECTED"
        items.append(d)
    return {"recoveries": items}


@router.post("/{match_id}/schedule", status_code=201)
def schedule_handover(
    match_id: str,
    payload: RecoveryScheduleRequest,
    request: Request,
    admin: dict = Depends(require_admin),
):
    ts = now_iso()
    code = f"REL-{secrets.token_hex(3).upper()}"
    qr_token = f"DET-QR-{match_id[:8].upper()}-{secrets.token_hex(4).upper()}"

    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, admin)
        _scope_admin(conn, admin, match["lost_campus_id"])
        if match["status"] not in ("verification_passed", "awaiting_handover"):
            raise HTTPException(status_code=400, detail="Ownership verification must be approved by an administrator before scheduling handover")

        existing = conn.execute("SELECT id FROM recovery_records WHERE match_id = ?", (match_id,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE recovery_records
                SET custody_location = ?, scheduled_handover_at = ?, approved_by_admin_id = ?,
                    notes = ?, status = 'Awaiting Handover', updated_at = ?
                WHERE id = ?
                """,
                (payload.custody_location, payload.scheduled_handover_at.isoformat(), admin["id"], payload.notes or "", ts, existing["id"]),
            )
            rec_id = existing["id"]
        else:
            rec_id = new_uuid()
            conn.execute(
                """
                INSERT INTO recovery_records
                (id, match_id, lost_report_id, found_report_id, custody_location, scheduled_handover_at,
                 approved_by_admin_id, handover_code, qr_token, notes, status, owner_confirmed,
                 finder_or_authority_confirmed, completed_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Awaiting Handover', 0, 0, NULL, ?, ?)
                """,
                (
                    rec_id,
                    match_id,
                    match["lost_report_id"],
                    match["found_report_id"],
                    payload.custody_location,
                    payload.scheduled_handover_at.isoformat(),
                    admin["id"],
                    code,
                    qr_token,
                    payload.notes or "",
                    ts,
                    ts,
                ),
            )

        conn.execute("UPDATE potential_matches SET status = 'awaiting_handover', updated_at = ? WHERE id = ?", (ts, match_id))
        conn.execute("UPDATE lost_reports SET status = 'Awaiting Handover', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
        conn.execute("UPDATE found_reports SET status = 'Awaiting Handover', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))

        case_notice(
            conn,
            user_id=match["lost_user_id"],
            match_id=match_id,
            title="Campus pickup scheduled — QR Custody Pass ready",
            body=f"Collect your item at {payload.custody_location}. Present your QR Digital Custody Pass or release code.",
            notification_type="handover_scheduled",
            dedupe_key=f"sched:{match_id}:{ts}",
        )
        _audit(conn, admin["id"], "handover_scheduled", "recovery_record", rec_id, {"custody_location": payload.custody_location}, request.client.host if request.client else None)
        record = dict(conn.execute("SELECT * FROM recovery_records WHERE id = ?", (rec_id,)).fetchone())

    return {"recovery": record}


@router.post("/{match_id}/confirm")
def confirm_handover(
    match_id: str,
    payload: RecoveryConfirmRequest,
    request: Request,
    user: dict = Depends(get_current_user),
):
    ts = now_iso()
    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        row = conn.execute("SELECT * FROM recovery_records WHERE match_id = ?", (match_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="No scheduled recovery found for this match")
        rec = dict(row)

        provided = payload.handover_code.strip().upper()
        if provided not in {rec["handover_code"].upper(), rec.get("qr_token", "").upper()}:
            raise HTTPException(status_code=400, detail="Invalid handover release code or QR token")

        if payload.role == "owner":
            if user["id"] != match["lost_user_id"]:
                raise HTTPException(status_code=403, detail="Only the item owner can submit owner confirmation")
            conn.execute("UPDATE recovery_records SET owner_confirmed = 1, updated_at = ? WHERE id = ?", (ts, rec["id"]))
            rec["owner_confirmed"] = 1
        else:
            if not _is_admin(user):
                raise HTTPException(status_code=403, detail="Only a Campus Administrator can confirm physical release")
            _scope_admin(conn, user, match["lost_campus_id"])
            conn.execute("UPDATE recovery_records SET finder_or_authority_confirmed = 1, updated_at = ? WHERE id = ?", (ts, rec["id"]))
            rec["finder_or_authority_confirmed"] = 1

        if rec["owner_confirmed"] and rec["finder_or_authority_confirmed"]:
            conn.execute("UPDATE recovery_records SET status = 'Recovered', completed_at = ?, updated_at = ? WHERE id = ?", (ts, ts, rec["id"]))
            conn.execute("UPDATE potential_matches SET status = 'recovered', updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Recovered', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Recovered', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))
            conn.execute("UPDATE investigations SET status = 'closed', current_stage = 'recovered', updated_at = ? WHERE id = ?", (ts, match["investigation_id"]))
            # Award trust karma for successful recovery
            conn.execute(
                "UPDATE profiles SET karma_points = karma_points + 35, verified_recoveries = verified_recoveries + 1, trust_tier = 'Guardian', updated_at = ? WHERE user_id IN (?, ?)",
                (ts, match["lost_user_id"], match["found_user_id"]),
            )
            for uid in (match["lost_user_id"], match["found_user_id"]):
                case_notice(
                    conn,
                    user_id=uid,
                    match_id=match_id,
                    title="Case closed — Item Recovered!",
                    body="Dual confirmation completed. +35 Community Trust Karma awarded.",
                    notification_type="recovered",
                    dedupe_key=f"recovered:{match_id}:{uid}",
                )

        _audit(conn, user["id"], f"handover_confirm_{payload.role}", "recovery_record", rec["id"], {"completed": bool(rec["owner_confirmed"] and rec["finder_or_authority_confirmed"])}, request.client.host if request.client else None)
        updated = dict(conn.execute("SELECT * FROM recovery_records WHERE id = ?", (rec["id"],)).fetchone())

    return {"recovery": updated}

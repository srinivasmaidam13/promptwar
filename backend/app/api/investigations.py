import json
from typing import Dict

from app.agents.detective_graph import evaluate_verification_answers
from app.api.common import (
    _assert_match_participant_or_admin,
    _audit,
    _is_admin,
    _load_report_images,
    _sanitize_found,
    _sanitize_lost,
    _scope_admin,
)
from app.core.security import get_current_user, rate_limit, require_admin
from app.db.database import get_conn, new_uuid, now_iso
from app.models.schemas import (
    AdminVerificationReviewRequest,
    MatchActionRequest,
    MatchMessageCreate,
    VerificationSubmitRequest,
    WeightSimulationRequest,
)
from app.services.events import publish_user_event
from app.services.matching import haversine_meters, redact_pii, simulate_weighted_match
from app.services.notifications import case_notice
from fastapi import APIRouter, Depends, HTTPException, Request

router = APIRouter(prefix="/investigations", tags=["Investigations"])


@router.get("/dashboard")
def get_investigations_dashboard(user: dict = Depends(get_current_user)):
    is_adm = _is_admin(user)
    with get_conn() as conn:
        lost_total = conn.execute("SELECT COUNT(*) AS c FROM lost_reports").fetchone()["c"]
        found_total = conn.execute("SELECT COUNT(*) AS c FROM found_reports").fetchone()["c"]
        active_inv = conn.execute("SELECT COUNT(*) AS c FROM investigations WHERE status = 'active'").fetchone()["c"]
        recovered_total = conn.execute("SELECT COUNT(*) AS c FROM recovery_records WHERE status = 'Recovered'").fetchone()["c"]

        if is_adm:
            matches_rows = conn.execute(
                """
                SELECT pm.*, lr.item_name AS lost_item_name, lr.last_known_location,
                       lr.status AS lost_status, lr.reward_pledge,
                       fr.item_name AS found_item_name, fr.discovery_location, fr.status AS found_status
                FROM potential_matches pm
                JOIN lost_reports lr ON lr.id = pm.lost_report_id
                JOIN found_reports fr ON fr.id = pm.found_report_id
                ORDER BY pm.overall_score DESC, pm.updated_at DESC
                LIMIT 50
                """
            ).fetchall()
        else:
            matches_rows = conn.execute(
                """
                SELECT pm.*, lr.item_name AS lost_item_name, lr.last_known_location,
                       lr.status AS lost_status, lr.reward_pledge,
                       fr.item_name AS found_item_name, fr.discovery_location, fr.status AS found_status
                FROM potential_matches pm
                JOIN lost_reports lr ON lr.id = pm.lost_report_id
                JOIN found_reports fr ON fr.id = pm.found_report_id
                WHERE lr.user_id = ? OR fr.user_id = ?
                ORDER BY pm.overall_score DESC, pm.updated_at DESC
                LIMIT 50
                """,
                (user["id"], user["id"]),
            ).fetchall()

        matches = []
        tier_counts = {"Strong": 0, "Possible": 0, "Weak": 0}
        for r in matches_rows:
            d = dict(r)
            d["matching_characteristics"] = json.loads(d["matching_characteristics"] or "[]")
            matches.append(d)
            if d["overall_score"] >= 85:
                tier_counts["Strong"] += 1
            elif d["overall_score"] >= 70:
                tier_counts["Possible"] += 1
            else:
                tier_counts["Weak"] += 1

        recent_logs = [
            dict(r)
            for r in conn.execute(
                "SELECT id, investigation_id, agent_name, action, status, duration_ms, created_at FROM agent_logs ORDER BY created_at DESC LIMIT 18"
            ).fetchall()
        ]

    return {
        "counts": {
            "lost_reports": lost_total,
            "found_reports": found_total,
            "active_investigations": active_inv,
            "potential_matches": len(matches),
            "recovered_items": recovered_total,
        },
        "confidence_distribution": tier_counts,
        "matches": matches,
        "recent_agent_activity": recent_logs,
    }


@router.get("/matches/{match_id}")
def get_match_details(match_id: str, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        lost_row = dict(conn.execute("SELECT * FROM lost_reports WHERE id = ?", (match["lost_report_id"],)).fetchone())
        found_row = dict(conn.execute("SELECT * FROM found_reports WHERE id = ?", (match["found_report_id"],)).fetchone())
        lost_images = _load_report_images(conn, "lost", lost_row["id"])
        found_images = _load_report_images(conn, "found", found_row["id"])

        agent_logs = []
        if match.get("investigation_id"):
            agent_logs = [
                {**dict(r), "structured_output": json.loads(r["structured_output"] or "{}")}
                for r in conn.execute(
                    "SELECT * FROM agent_logs WHERE investigation_id = ? ORDER BY created_at ASC",
                    (match["investigation_id"],),
                ).fetchall()
            ]

        latest_verification = conn.execute(
            "SELECT * FROM verification_responses WHERE match_id = ? ORDER BY created_at DESC LIMIT 1",
            (match_id,),
        ).fetchone()
        recovery = conn.execute(
            "SELECT * FROM recovery_records WHERE match_id = ?",
            (match_id,),
        ).fetchone()
        messages = [
            dict(m)
            for m in conn.execute(
                "SELECT id, match_id, sender_user_id, sender_role_label, body, redacted_pii, created_at FROM case_messages WHERE match_id = ? ORDER BY created_at ASC",
                (match_id,),
            ).fetchall()
        ]

    dist_m = None
    if all(v is not None for v in (lost_row.get("latitude"), lost_row.get("longitude"), found_row.get("latitude"), found_row.get("longitude"))):
        dist_m = round(
            haversine_meters(lost_row["latitude"], lost_row["longitude"], found_row["latitude"], found_row["longitude"]),
            1,
        )

    match_payload = {
        k: v
        for k, v in match.items()
        if k not in ("lost_user_id", "found_user_id", "lost_campus_id", "found_campus_id")
    }
    match_payload["matching_characteristics"] = json.loads(match_payload.get("matching_characteristics") or "[]")
    match_payload["distance_meters"] = dist_m

    verif_payload = None
    if latest_verification:
        verif_payload = dict(latest_verification)
        verif_payload["answers"] = json.loads(verif_payload["answers"] or "[]")

    return {
        "match": match_payload,
        "lost_report": {
            **_sanitize_lost(lost_row, user),
            "primary_image_url": lost_images[0]["public_url"] if lost_images else None,
            "images": lost_images,
        },
        "found_report": {
            **_sanitize_found(found_row, user),
            "primary_image_url": found_images[0]["public_url"] if found_images else None,
            "images": found_images,
        },
        "agent_logs": agent_logs,
        "verification": verif_payload,
        "recovery": dict(recovery) if recovery else None,
        "messages": [
            {
                **m,
                "is_self": m["sender_user_id"] == user["id"],
            }
            for m in messages
        ],
    }


@router.post("/matches/{match_id}/simulate-weights")
def simulate_match_weights(match_id: str, payload: WeightSimulationRequest, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
    return simulate_weighted_match(match, payload.model_dump())


@router.get("/matches/{match_id}/messages")
def list_match_messages(match_id: str, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        _assert_match_participant_or_admin(conn, match_id, user)
        rows = conn.execute(
            "SELECT id, match_id, sender_user_id, sender_role_label, body, redacted_pii, created_at FROM case_messages WHERE match_id = ? ORDER BY created_at ASC",
            (match_id,),
        ).fetchall()
    return {
        "messages": [{**dict(r), "is_self": r["sender_user_id"] == user["id"]} for r in rows]
    }


@router.post("/matches/{match_id}/messages", status_code=201)
def post_match_message(match_id: str, payload: MatchMessageCreate, user: dict = Depends(get_current_user)):
    rate_limit(f"chat:{user['id']}", max_requests=30, window_seconds=60)
    cleaned_body, redacted = redact_pii(payload.body)
    ts = now_iso()
    mid = new_uuid()

    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        if _is_admin(user):
            role_label = "Campus Administrator"
        elif user["id"] == match["lost_user_id"]:
            role_label = "Claimant (Owner)"
        else:
            role_label = "Finder (Verified)"

        conn.execute(
            "INSERT INTO case_messages VALUES (?, ?, ?, ?, ?, ?, ?)",
            (mid, match_id, user["id"], role_label, cleaned_body, 1 if redacted else 0, ts),
        )

        # Notify the other party via in-app notification & SSE
        recipients = {match["lost_user_id"], match["found_user_id"]} - {user["id"]}
        for target_uid in recipients:
            case_notice(
                conn,
                user_id=target_uid,
                match_id=match_id,
                title=f"New secure message from {role_label}",
                body=cleaned_body[:140],
                notification_type="case_message",
                dedupe_key=f"msg:{mid}:{target_uid}",
            )
            publish_user_event(
                target_uid,
                "case_message",
                {
                    "id": mid,
                    "match_id": match_id,
                    "sender_role_label": role_label,
                    "body": cleaned_body,
                    "redacted_pii": redacted,
                    "created_at": ts,
                },
            )

    return {
        "message": {
            "id": mid,
            "match_id": match_id,
            "sender_role_label": role_label,
            "body": cleaned_body,
            "redacted_pii": redacted,
            "created_at": ts,
            "is_self": True,
        }
    }


@router.get("/matches/{match_id}/dossier")
def export_case_dossier(match_id: str, user: dict = Depends(get_current_user)):
    details = get_match_details(match_id, user)
    return {
        "dossier_version": "2.0",
        "generated_at": now_iso(),
        "case_id": match_id,
        **details,
    }


@router.post("/matches/{match_id}/action")
def act_on_match(match_id: str, payload: MatchActionRequest, request: Request, user: dict = Depends(get_current_user)):
    ts = now_iso()
    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        if payload.action == "start_verification":
            if user["id"] != match["lost_user_id"] and not _is_admin(user):
                raise HTTPException(status_code=403, detail="Only the item owner or an admin can start ownership verification")
            conn.execute("UPDATE potential_matches SET status = 'awaiting_verification', updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Awaiting Verification', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Awaiting Verification', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))
        elif payload.action == "reject":
            conn.execute("UPDATE potential_matches SET status = 'rejected', updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Under Investigation', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Under Investigation', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))
        elif payload.action == "flag_admin":
            conn.execute("UPDATE potential_matches SET flagged_for_admin = 1, updated_at = ? WHERE id = ?", (ts, match_id))
            admins = conn.execute(
                "SELECT u.id FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.is_active = 1 AND (u.role = 'super_admin' OR (u.role = 'campus_admin' AND p.campus_id = ?))",
                (match["lost_campus_id"],),
            ).fetchall()
            for adm in admins:
                case_notice(
                    conn,
                    user_id=adm["id"],
                    match_id=match_id,
                    title="Match flagged for administrator review",
                    body=payload.reason or "A participant requested staff inspection on this match.",
                    notification_type="admin_alert",
                    dedupe_key=f"flag:{match_id}:{adm['id']}",
                )
        _audit(conn, user["id"], f"match_{payload.action}", "potential_match", match_id, {"reason": payload.reason}, request.client.host if request.client else None)
    return {"match_id": match_id, "action": payload.action, "status": "updated"}


@router.get("/verification/{match_id}")
def get_verification_workflow(match_id: str, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        is_adm = _is_admin(user)
        is_owner = user["id"] == match["lost_user_id"]
        is_finder = user["id"] == match["found_user_id"]

        questions_rows = conn.execute(
            "SELECT id, question_text, expected_answer, question_order FROM verification_questions WHERE match_id = ? ORDER BY question_order ASC",
            (match_id,),
        ).fetchall()
        questions = []
        for q in questions_rows:
            qd = {"id": q["id"], "question_text": q["question_text"], "question_order": q["question_order"]}
            if is_adm or is_finder:
                qd["expected_answer"] = q["expected_answer"]
            questions.append(qd)

        responses = [
            {**dict(r), "answers": json.loads(r["answers"] or "[]")}
            for r in conn.execute(
                "SELECT * FROM verification_responses WHERE match_id = ? ORDER BY created_at DESC",
                (match_id,),
            ).fetchall()
        ]
        found = dict(conn.execute("SELECT * FROM found_reports WHERE id = ?", (match["found_report_id"],)).fetchone())
        lost = dict(conn.execute("SELECT * FROM lost_reports WHERE id = ?", (match["lost_report_id"],)).fetchone())

    return {
        "match": {
            "id": match["id"],
            "overall_score": match["overall_score"],
            "confidence_tier": match["confidence_tier"],
            "status": match["status"],
        },
        "viewer_role": "admin" if is_adm else ("owner" if is_owner else "finder"),
        "questions": questions,
        "responses": responses,
        "private_evidence": found["private_identifying_details"] if (is_adm or is_finder) else None,
        "lost_notes": lost["private_verification_notes"] if (is_adm or is_owner) else None,
    }


@router.post("/verification/{match_id}/submit", status_code=201)
def submit_verification_answers(
    match_id: str,
    payload: VerificationSubmitRequest,
    request: Request,
    user: dict = Depends(get_current_user),
):
    rate_limit(f"verify-submit:{user['id']}", max_requests=10, window_seconds=60)
    ts = now_iso()

    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, user)
        if user["id"] != match["lost_user_id"] and not _is_admin(user):
            raise HTTPException(status_code=403, detail="Only the item owner can submit ownership verification answers")

        questions = [
            dict(q)
            for q in conn.execute(
                "SELECT id, question_text, expected_answer FROM verification_questions WHERE match_id = ? ORDER BY question_order ASC",
                (match_id,),
            ).fetchall()
        ]
        if not questions:
            raise HTTPException(status_code=400, detail="No automated verification questions exist for this match; request administrator review.")

        eval_res = evaluate_verification_answers(
            questions, [item.model_dump() for item in payload.answers]
        )
        rid = new_uuid()
        conn.execute(
            "INSERT INTO verification_responses VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)",
            (
                rid,
                match_id,
                user["id"],
                json.dumps([item.model_dump() for item in payload.answers]),
                eval_res["evaluation_score"],
                1 if eval_res["passed"] else 0,
                1 if eval_res["suspicious_flag"] else 0,
                eval_res["evaluator_notes"],
                ts,
                ts,
            ),
        )

        new_status = "Awaiting Verification" if eval_res["passed"] else "Disputed"
        conn.execute(
            "UPDATE potential_matches SET status = ?, flagged_for_admin = ?, updated_at = ? WHERE id = ?",
            ("verification_submitted" if eval_res["passed"] else "disputed", 1 if eval_res["suspicious_flag"] else 0, ts, match_id),
        )
        conn.execute("UPDATE lost_reports SET status = ?, updated_at = ? WHERE id = ?", (new_status, ts, match["lost_report_id"]))
        conn.execute("UPDATE found_reports SET status = ?, updated_at = ? WHERE id = ?", (new_status, ts, match["found_report_id"]))

        admins = conn.execute(
            "SELECT u.id FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.is_active = 1 AND (u.role = 'super_admin' OR (u.role = 'campus_admin' AND p.campus_id = ?))",
            (match["lost_campus_id"],),
        ).fetchall()
        for adm in admins:
            case_notice(
                conn,
                user_id=adm["id"],
                match_id=match_id,
                title="Verification ready for staff review",
                body=f"Claimant scored {eval_res['evaluation_score']}% against private evidence.",
                notification_type="admin_review",
                dedupe_key=f"verif-review:{rid}:{adm['id']}",
            )
        _audit(conn, user["id"], "verification_submitted", "potential_match", match_id, {"score": eval_res["evaluation_score"]}, request.client.host if request.client else None)

    return {"response_id": rid, **eval_res}


@router.post("/verification/{match_id}/admin-review")
def admin_review_verification(
    match_id: str,
    payload: AdminVerificationReviewRequest,
    request: Request,
    admin: dict = Depends(require_admin),
):
    ts = now_iso()
    with get_conn(write_lock=True) as conn:
        match = _assert_match_participant_or_admin(conn, match_id, admin)
        _scope_admin(conn, admin, match["lost_campus_id"])

        latest = conn.execute(
            "SELECT id FROM verification_responses WHERE match_id = ? ORDER BY created_at DESC LIMIT 1",
            (match_id,),
        ).fetchone()
        if latest:
            conn.execute(
                "UPDATE verification_responses SET admin_reviewed_by = ?, admin_decision = ?, updated_at = ? WHERE id = ?",
                (admin["id"], payload.decision, ts, latest["id"]),
            )

        if payload.decision == "approve":
            conn.execute("UPDATE potential_matches SET status = 'verification_passed', flagged_for_admin = 0, updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Verification Passed', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Verification Passed', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))
            case_notice(
                conn,
                user_id=match["lost_user_id"],
                match_id=match_id,
                title="Ownership approved! Schedule campus pickup",
                body="Campus staff approved your ownership evidence. Open Recovery to book your pickup slot & QR Custody Pass.",
                notification_type="verification_approved",
                dedupe_key=f"approved:{match_id}:{ts}",
            )
        elif payload.decision == "dispute":
            conn.execute("UPDATE potential_matches SET status = 'disputed', flagged_for_admin = 1, updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Disputed', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Disputed', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))
        else:
            conn.execute("UPDATE potential_matches SET status = 'rejected', updated_at = ? WHERE id = ?", (ts, match_id))
            conn.execute("UPDATE lost_reports SET status = 'Under Investigation', updated_at = ? WHERE id = ?", (ts, match["lost_report_id"]))
            conn.execute("UPDATE found_reports SET status = 'Under Investigation', updated_at = ? WHERE id = ?", (ts, match["found_report_id"]))

        _audit(conn, admin["id"], f"verification_{payload.decision}", "potential_match", match_id, {"notes": payload.notes}, request.client.host if request.client else None)

    return {"match_id": match_id, "decision": payload.decision}

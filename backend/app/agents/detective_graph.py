import json
import time
from datetime import datetime, timedelta, timezone
from heapq import nlargest
from typing import Any, Dict, List, Literal, NotRequired, Optional, TypedDict

from app.core.config import get_settings
from app.db.database import get_conn, new_uuid, now_iso
from app.services.events import publish_user_event
from app.services.matching import (
    compute_weighted_match,
    description_similarity,
    get_matching_config,
    haversine_meters,
)
from app.services.notifications import create_notification
from langgraph.graph import END, StateGraph


class InvestigationState(TypedDict):
    investigation_id: str
    trigger_type: Literal["lost", "found"]
    report_id: str
    report_data: Dict[str, Any]
    detected_attributes: Dict[str, Any]
    matching_config: NotRequired[Dict[str, float]]
    candidate_matches: List[Dict[str, Any]]
    top_match: Optional[Dict[str, Any]]
    context_summary: str
    notifications_sent: List[str]
    recovery_recommendation: str
    suspicious_flags: List[str]
    agent_trace: List[Dict[str, Any]]


def _log_agent_action(
    investigation_id: str,
    agent_name: str,
    action: str,
    structured_output: Dict[str, Any],
    duration_ms: int,
    status: str = "completed",
) -> None:
    ts = now_iso()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO agent_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                new_uuid(),
                investigation_id,
                agent_name,
                action,
                status,
                json.dumps(structured_output),
                duration_ms,
                ts,
                ts,
            ),
        )


def _get_report_embeddings(conn, report_type: str, report_id: str) -> List[List[float]]:
    col = "lost_report_id" if report_type == "lost" else "found_report_id"
    rows = conn.execute(
        f"""
        SELECT ie.embedding
        FROM item_images ii
        JOIN image_embeddings ie ON ie.image_id = ii.id
        WHERE ii.{col} = ?
        ORDER BY ii.is_primary DESC, ii.gallery_order ASC, ii.created_at DESC
        LIMIT 4
        """,
        (report_id,),
    ).fetchall()
    embeddings: List[List[float]] = []
    for row in rows:
        try:
            embeddings.append(json.loads(row["embedding"]))
        except Exception:
            continue
    return embeddings


def object_detection_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    report = state["report_data"]
    col = "lost_report_id" if state["trigger_type"] == "lost" else "found_report_id"

    detected_objects: List[Dict[str, Any]] = []
    visual_attrs: Dict[str, Any] = {}
    suspicious_flags: List[str] = []
    image_count = 0

    with get_conn() as conn:
        img_rows = conn.execute(
            f"SELECT detected_objects, visual_attributes FROM item_images WHERE {col} = ? ORDER BY is_primary DESC, gallery_order ASC",
            (state["report_id"],),
        ).fetchall()
        image_count = len(img_rows)
        for img_row in img_rows:
            detected_objects.extend(json.loads(img_row["detected_objects"] or "[]"))
            if not visual_attrs:
                visual_attrs = json.loads(img_row["visual_attributes"] or "{}")

        table = "lost_reports" if state["trigger_type"] == "lost" else "found_reports"
        recent = conn.execute(
            f"SELECT id, item_name, description FROM {table} WHERE user_id = ? AND id != ?",
            (report["user_id"], state["report_id"]),
        ).fetchall()
        for r in recent:
            sim = description_similarity(
                f"{report['item_name']} {report['description']}",
                f"{r['item_name']} {r['description']}",
            )
            if sim >= 88.0:
                suspicious_flags.append(f"Potential duplicate of report {r['id']} ({sim}% text overlap)")

    if len(report.get("description", "")) < 10:
        suspicious_flags.append("Unusually sparse item description")

    out = {
        "image_count": image_count,
        "detected_objects": detected_objects[:10],
        "visual_attributes": visual_attrs,
        "suspicious_flags": suspicious_flags,
    }
    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "ObjectDetectionAgent",
        f"Analyzed {image_count} image(s) and duplicate signals for {state['trigger_type']} report",
        out,
        dur,
    )
    return {
        **state,
        "detected_attributes": out,
        "suspicious_flags": suspicious_flags,
        "agent_trace": [*state["agent_trace"], {"agent": "ObjectDetectionAgent", "duration_ms": dur, **out}],
    }


def intelligent_matching_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    cfg = get_matching_config()
    trigger = state["trigger_type"]
    report = state["report_data"]
    evaluated = 0
    qualifying = 0
    top_candidates: List[Dict[str, Any]] = []
    opposite = "found" if trigger == "lost" else "lost"
    settings = get_settings()

    event_time = datetime.fromisoformat(report[f"{trigger}_at"].replace("Z", "+00:00")).astimezone(timezone.utc)
    period = timedelta(days=settings.match_window_days)
    lower, upper = (event_time, event_time + period) if trigger == "lost" else (event_time - period, event_time)
    opposite_time = f"rep.{opposite}_at"

    with get_conn() as conn:
        src_embs = _get_report_embeddings(conn, trigger, state["report_id"])
        rows = conn.execute(
            f"""
            SELECT rep.*
            FROM {opposite}_reports rep
            WHERE rep.campus_id = ? AND rep.user_id != ?
              AND rep.status NOT IN ('Verification Passed', 'Awaiting Handover', 'Recovered', 'Closed')
              AND datetime({opposite_time}) BETWEEN datetime(?) AND datetime(?)
            """,
            (report["campus_id"], report["user_id"], lower.isoformat(), upper.isoformat()),
        ).fetchall()

        for row in rows:
            coordinates = (report.get("latitude"), report.get("longitude"), row["latitude"], row["longitude"])
            if all(value is not None for value in coordinates):
                if haversine_meters(*coordinates) > settings.match_distance_meters:  # type: ignore[arg-type]
                    continue

            opposite_report = dict(row)
            # Only auto-match lost reports that have watchlist enabled (if trigger is found)
            if opposite == "lost" and opposite_report.get("watchlist_enabled") == 0:
                continue

            opposite_embs = _get_report_embeddings(conn, opposite, opposite_report["id"])
            if trigger == "lost":
                lost, found = report, opposite_report
                lost_embs, found_embs = src_embs, opposite_embs
            else:
                lost, found = opposite_report, report
                lost_embs, found_embs = opposite_embs, src_embs

            scored = compute_weighted_match(lost, found, lost_embs, found_embs, cfg)
            evaluated += 1
            if scored["overall_score"] >= cfg["threshold_weak"]:
                qualifying += 1
            candidate = {"lost_report": lost, "found_report": found, **scored}
            if len(top_candidates) < 5 or candidate["overall_score"] > top_candidates[-1]["overall_score"]:
                top_candidates = nlargest(5, [*top_candidates, candidate], key=lambda match: match["overall_score"])

    top_match = top_candidates[0] if top_candidates and top_candidates[0]["overall_score"] >= cfg["threshold_weak"] else None

    out = {
        "candidates_evaluated": evaluated,
        "matches_above_threshold": qualifying,
        "top_score": top_candidates[0]["overall_score"] if top_candidates else 0.0,
    }
    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "IntelligentMatchingAgent",
        f"Evaluated {evaluated} candidate reports via multi-image vector + weighted scoring",
        out,
        dur,
    )
    return {
        **state,
        "candidate_matches": top_candidates,
        "matching_config": cfg,
        "top_match": top_match,
        "agent_trace": [*state["agent_trace"], {"agent": "IntelligentMatchingAgent", "duration_ms": dur, **out}],
    }


def context_investigation_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    cfg = state.get("matching_config") or get_matching_config()
    top = state.get("top_match")
    ts = now_iso()

    if not top:
        summary = (
            f"No candidate met the {cfg['threshold_weak']}% notification threshold yet. "
            "Report remains under active Auto-Hunt monitoring as new submissions arrive."
        )
        with get_conn() as conn:
            table = "lost_reports" if state["trigger_type"] == "lost" else "found_reports"
            conn.execute(
                f"UPDATE {table} SET status = 'Under Investigation', updated_at = ? WHERE id = ?",
                (ts, state["report_id"]),
            )
            conn.execute(
                "UPDATE investigations SET summary = ?, current_stage = 'monitoring', updated_at = ? WHERE id = ?",
                (summary, ts, state["investigation_id"]),
            )
        dur = int((time.perf_counter() - t0) * 1000)
        _log_agent_action(
            state["investigation_id"],
            "ContextInvestigationAgent",
            "Completed contextual evaluation; placed report in Auto-Hunt monitoring",
            {"summary": summary},
            dur,
        )
        return {
            **state,
            "context_summary": summary,
            "agent_trace": [*state["agent_trace"], {"agent": "ContextInvestigationAgent", "duration_ms": dur, "summary": summary}],
        }

    persisted_match_id: Optional[str] = None
    with get_conn(write_lock=True) as conn:
        for cand in state["candidate_matches"]:
            if cand["overall_score"] < cfg["threshold_weak"]:
                continue
            lost_id = cand["lost_report"]["id"]
            found_id = cand["found_report"]["id"]
            existing = conn.execute(
                "SELECT id FROM potential_matches WHERE lost_report_id = ? AND found_report_id = ?",
                (lost_id, found_id),
            ).fetchone()
            if existing:
                mid = existing["id"]
                conn.execute(
                    """
                    UPDATE potential_matches
                    SET overall_score = ?, image_score = ?, description_score = ?,
                        location_score = ?, time_score = ?, category_score = ?,
                        confidence_tier = ?, explanation = ?, matching_characteristics = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        cand["overall_score"],
                        cand["image_score"],
                        cand["description_score"],
                        cand["location_score"],
                        cand["time_score"],
                        cand["category_score"],
                        cand["confidence_tier"],
                        cand["explanation"],
                        json.dumps(cand["matching_characteristics"]),
                        ts,
                        mid,
                    ),
                )
            else:
                mid = new_uuid()
                conn.execute(
                    """
                    INSERT INTO potential_matches VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?
                    )
                    """,
                    (
                        mid,
                        state["investigation_id"],
                        lost_id,
                        found_id,
                        cand["overall_score"],
                        cand["image_score"],
                        cand["description_score"],
                        cand["location_score"],
                        cand["time_score"],
                        cand["category_score"],
                        cand["confidence_tier"],
                        cand["explanation"],
                        json.dumps(cand["matching_characteristics"]),
                        ts,
                        ts,
                    ),
                )
            cand["match_id"] = mid
            if persisted_match_id is None:
                persisted_match_id = mid
                top["match_id"] = mid

        conn.execute(
            "UPDATE lost_reports SET status = 'Potential Match Found', updated_at = ? WHERE id = ? AND status IN ('Reported', 'Under Investigation')",
            (ts, top["lost_report"]["id"]),
        )
        conn.execute(
            "UPDATE found_reports SET status = 'Potential Match Found', updated_at = ? WHERE id = ? AND status IN ('Reported', 'Under Investigation')",
            (ts, top["found_report"]["id"]),
        )
        dist_txt = f"{top['distance_meters']}m" if top.get("distance_meters") is not None else "same campus"
        hrs_txt = f"{top['hours_diff']}h" if top.get("hours_diff") is not None else "within window"
        summary = (
            f"Contextual investigation linked '{top['lost_report']['item_name']}' with "
            f"'{top['found_report']['item_name']}' ({top['overall_score']}% — {top['confidence_tier']}). "
            f"Spatial proximity: {dist_txt}; temporal delta: {hrs_txt}."
        )
        conn.execute(
            "UPDATE investigations SET lost_report_id = ?, found_report_id = ?, summary = ?, current_stage = 'matched', updated_at = ? WHERE id = ?",
            (top["lost_report"]["id"], top["found_report"]["id"], summary, ts, state["investigation_id"]),
        )

    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "ContextInvestigationAgent",
        "Correlated campus location, time window, and category context",
        {"match_id": persisted_match_id, "summary": summary},
        dur,
    )
    return {
        **state,
        "top_match": top,
        "context_summary": summary,
        "agent_trace": [*state["agent_trace"], {"agent": "ContextInvestigationAgent", "duration_ms": dur, "summary": summary}],
    }


def ownership_verification_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    generated = 0
    manual_review = 0
    ts = now_iso()
    with get_conn(write_lock=True) as conn:
        for candidate in state["candidate_matches"]:
            match_id = candidate.get("match_id")
            if not match_id:
                continue
            existing = conn.execute("SELECT 1 FROM verification_questions WHERE match_id = ?", (match_id,)).fetchone()
            if existing:
                continue
            found = candidate["found_report"]
            expected = (found.get("private_identifying_details") or "").strip()
            if not expected:
                manual_review += 1
                continue
            conn.execute(
                "INSERT INTO verification_questions VALUES (?, ?, ?, ?, 1, ?, ?)",
                (
                    new_uuid(),
                    match_id,
                    "What hidden identifying details or contents would campus staff find on or inside the item?",
                    expected,
                    ts,
                    ts,
                ),
            )
            generated += 1

    output = {"question_count": generated, "requires_staff_evidence": manual_review}
    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "OwnershipVerificationAgent",
        "Prepared verification challenges from private finder evidence",
        output,
        dur,
    )
    return {
        **state,
        "agent_trace": [*state["agent_trace"], {"agent": "OwnershipVerificationAgent", "duration_ms": dur, **output}],
    }


def evaluate_verification_answers(
    questions: List[Dict[str, Any]],
    submitted_answers: List[Dict[str, str]],
) -> Dict[str, Any]:
    answer_map = {answer["question_id"]: answer["answer"] for answer in submitted_answers}
    scores = [
        description_similarity(answer_map[question["id"]], question["expected_answer"])
        if answer_map.get(question["id"])
        else 0.0
        for question in questions
    ]
    score = round(sum(scores) / len(scores), 1) if scores else 0.0
    passed = score >= 65.0
    return {
        "evaluation_score": score,
        "passed": passed,
        "suspicious_flag": score < 25.0,
        "evaluator_notes": (
            "The responses align closely with the withheld evidence. Ready for Campus Administrator sign-off."
            if passed
            else "A campus administrator will review the responses and may request additional proof."
        ),
        "evaluator_mode": "semantic_token_similarity",
    }


def notification_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    sent: List[str] = []

    with get_conn(write_lock=True) as conn:
        for candidate in state["candidate_matches"]:
            match_id = candidate.get("match_id")
            if not match_id:
                continue
            lost = candidate["lost_report"]
            dedupe_key = f"match:{match_id}:{lost['user_id']}"
            nid = create_notification(
                conn,
                user_id=lost["user_id"],
                title=f"Potential match ({candidate['overall_score']}%): {lost['item_name']}",
                body="Open the match dossier to verify ownership, message securely, or request campus admin review.",
                notification_type="match_alert",
                match_id=match_id,
                dedupe_key=dedupe_key,
            )
            if nid:
                sent.append(dedupe_key)

        if state.get("suspicious_flags"):
            admins = conn.execute(
                """
                SELECT u.id FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                WHERE u.is_active = 1 AND (u.role = 'super_admin' OR (u.role = 'campus_admin' AND p.campus_id = ?))
                """,
                (state["report_data"].get("campus_id"),),
            ).fetchall()
            for adm in admins:
                dedupe_key = f"suspicious:{state['report_id']}:{adm['id']}"
                nid = create_notification(
                    conn,
                    user_id=adm["id"],
                    title=f"Suspicious Report Flagged: {state['report_data']['item_name']}",
                    body="; ".join(state["suspicious_flags"]),
                    notification_type="admin_alert",
                    match_id=None,
                    dedupe_key=dedupe_key,
                )
                if nid:
                    sent.append(dedupe_key)

    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "NotificationAgent",
        f"Dispatched {len(sent)} real-time deduplicated alert(s)",
        {"notifications_sent": len(sent)},
        dur,
    )
    return {
        **state,
        "notifications_sent": sent,
        "agent_trace": [*state["agent_trace"], {"agent": "NotificationAgent", "duration_ms": dur, "sent_count": len(sent)}],
    }


def recovery_coordination_node(state: InvestigationState) -> InvestigationState:
    t0 = time.perf_counter()
    top = state.get("top_match")
    if top and top.get("match_id"):
        rec = (
            "Awaiting owner verification. Once verified and approved by Campus Administrator, "
            "issue a QR Digital Custody Pass for dual-confirmed handover."
        )
    else:
        rec = "Investigation remains open under Auto-Hunt; recovery coordination will activate once a match is verified."

    dur = int((time.perf_counter() - t0) * 1000)
    _log_agent_action(
        state["investigation_id"],
        "RecoveryCoordinationAgent",
        "Prepared recovery custody & QR dual-confirmation protocol",
        {"recommendation": rec},
        dur,
    )
    return {
        **state,
        "recovery_recommendation": rec,
        "agent_trace": [*state["agent_trace"], {"agent": "RecoveryCoordinationAgent", "duration_ms": dur, "recommendation": rec}],
    }


def _build_detective_graph():
    graph = StateGraph(InvestigationState)
    graph.add_node("object_detection", object_detection_node)
    graph.add_node("intelligent_matching", intelligent_matching_node)
    graph.add_node("context_investigation", context_investigation_node)
    graph.add_node("ownership_verification", ownership_verification_node)
    graph.add_node("notification", notification_node)
    graph.add_node("recovery_coordination", recovery_coordination_node)

    graph.set_entry_point("object_detection")
    graph.add_edge("object_detection", "intelligent_matching")
    graph.add_edge("intelligent_matching", "context_investigation")
    graph.add_edge("context_investigation", "ownership_verification")
    graph.add_edge("ownership_verification", "notification")
    graph.add_edge("notification", "recovery_coordination")
    graph.add_edge("recovery_coordination", END)
    return graph.compile()


DETECTIVE_GRAPH = _build_detective_graph()


def run_detective_investigation(trigger_type: Literal["lost", "found"], report_data: Dict[str, Any]) -> InvestigationState:
    inv_id = new_uuid()
    ts = now_iso()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO investigations VALUES (?, ?, ?, 'active', 'normal', 'Investigation initiated', 'intake', '{}', ?, ?)",
            (
                inv_id,
                report_data["id"] if trigger_type == "lost" else None,
                report_data["id"] if trigger_type == "found" else None,
                ts,
                ts,
            ),
        )

    initial_state: InvestigationState = {
        "investigation_id": inv_id,
        "trigger_type": trigger_type,
        "report_id": report_data["id"],
        "report_data": report_data,
        "detected_attributes": {},
        "candidate_matches": [],
        "top_match": None,
        "context_summary": "",
        "notifications_sent": [],
        "recovery_recommendation": "",
        "suspicious_flags": [],
        "agent_trace": [],
    }
    final_state = DETECTIVE_GRAPH.invoke(initial_state)
    final_state.pop("matching_config", None)

    with get_conn() as conn:
        conn.execute(
            "UPDATE investigations SET state_snapshot = ?, updated_at = ? WHERE id = ?",
            (json.dumps({"agent_trace": final_state["agent_trace"]}), now_iso(), inv_id),
        )

    publish_user_event(
        report_data["user_id"],
        "investigation_completed",
        {
            "investigation_id": inv_id,
            "report_id": report_data["id"],
            "trigger_type": trigger_type,
            "top_score": final_state["top_match"]["overall_score"] if final_state.get("top_match") else None,
        },
    )
    return final_state

import sqlite3
from typing import Optional

from app.db.database import new_uuid, now_iso
from app.services.events import publish_user_event


def create_notification(
    conn,
    user_id: str,
    title: str,
    body: str,
    notification_type: str = "match_alert",
    match_id: Optional[str] = None,
    channel: str = "in_app",
    dedupe_key: Optional[str] = None,
) -> Optional[str]:
    if dedupe_key:
        existing = conn.execute("SELECT id FROM notifications WHERE dedupe_key = ?", (dedupe_key,)).fetchone()
        if existing:
            return None

    nid = new_uuid()
    ts = now_iso()
    try:
        conn.execute(
            """
            INSERT INTO notifications
            (id, user_id, match_id, title, body, notification_type, channel, dedupe_key, is_read, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (nid, user_id, match_id, title, body, notification_type, channel, dedupe_key, ts, ts),
        )
    except sqlite3.IntegrityError:
        return None

    unread_row = conn.execute(
        "SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0",
        (user_id,),
    ).fetchone()
    unread_count = unread_row["total"] if unread_row else 1

    publish_user_event(
        user_id,
        "notification",
        {
            "id": nid,
            "title": title,
            "body": body,
            "notification_type": notification_type,
            "match_id": match_id,
            "unread_count": unread_count,
            "created_at": ts,
        },
    )
    return nid


def case_notice(
    conn,
    *,
    user_id: str,
    match_id: str,
    title: str,
    body: str,
    notification_type: str,
    dedupe_key: Optional[str] = None,
) -> Optional[str]:
    return create_notification(
        conn,
        user_id=user_id,
        title=title,
        body=body,
        notification_type=notification_type,
        match_id=match_id,
        dedupe_key=dedupe_key,
    )

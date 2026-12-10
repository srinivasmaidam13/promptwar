from app.core.security import get_current_user
from app.db.database import get_conn, now_iso
from app.services.events import subscribe_user_events
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (user["id"],),
        ).fetchall()
    return {"notifications": [{**dict(r), "is_read": bool(r["is_read"])} for r in rows]}


@router.get("/unread-count")
def unread_count(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0",
            (user["id"],),
        ).fetchone()
    return {"unread_count": row["total"] if row else 0}


@router.post("/{notification_id}/read")
def mark_read(notification_id: str, user: dict = Depends(get_current_user)):
    with get_conn(write_lock=True) as conn:
        res = conn.execute(
            "UPDATE notifications SET is_read = 1, updated_at = ? WHERE id = ? AND user_id = ?",
            (now_iso(), notification_id, user["id"]),
        )
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="Notification not found")
    return {"status": "read"}


@router.post("/read-all")
def mark_all_read(user: dict = Depends(get_current_user)):
    with get_conn(write_lock=True) as conn:
        conn.execute(
            "UPDATE notifications SET is_read = 1, updated_at = ? WHERE user_id = ? AND is_read = 0",
            (now_iso(), user["id"]),
        )
    return {"status": "all_read"}


@router.get("/stream")
async def stream_notifications(user: dict = Depends(get_current_user)):
    return StreamingResponse(
        subscribe_user_events(user["id"]),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

from app.db.database import get_conn
from fastapi import APIRouter

router = APIRouter(prefix="/campuses", tags=["Campuses"])


@router.get("")
def list_campuses():
    with get_conn() as conn:
        campuses = [dict(r) for r in conn.execute("SELECT * FROM campuses ORDER BY name").fetchall()]
        locations = [dict(r) for r in conn.execute("SELECT * FROM campus_locations ORDER BY name").fetchall()]
    by_campus = {c["id"]: [] for c in campuses}
    for loc in locations:
        by_campus.setdefault(loc["campus_id"], []).append(loc)
    for c in campuses:
        c["locations"] = by_campus.get(c["id"], [])
    return {"campuses": campuses}

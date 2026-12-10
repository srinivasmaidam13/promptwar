import json
import sqlite3
import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Generator, Sequence

from app.core.config import get_settings
from app.core.security import hash_password


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_uuid() -> str:
    return str(uuid.uuid4())


def get_db_path() -> Path:
    settings = get_settings()
    return settings.data_dir / "detective.db"


def using_postgres() -> bool:
    return bool(get_settings().database_url)


DatabaseConnection = sqlite3.Connection | Any
_report_connection: ContextVar[DatabaseConnection | None] = ContextVar("report_connection", default=None)


@contextmanager
def report_transaction():
    """Commit the report and all synchronous graph writes in one transaction."""
    with get_conn(write_lock=True) as conn:
        token = _report_connection.set(conn)
        try:
            yield conn
        finally:
            _report_connection.reset(token)


@contextmanager
def get_conn(*, write_lock: bool = False) -> Generator[DatabaseConnection, None, None]:
    active = _report_connection.get()
    if active is not None:
        yield active
        return

    if using_postgres():
        import psycopg
        from psycopg.rows import dict_row

        with psycopg.connect(get_settings().database_url, row_factory=dict_row) as connection:
            with connection.transaction():
                if write_lock:
                    connection.execute("SELECT pg_advisory_xact_lock(1572366840)")
                yield connection
        return

    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        if write_lock:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    if using_postgres():
        with get_conn() as conn:
            conn.execute("SELECT key FROM system_settings LIMIT 1")
        return
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(Path(__file__).with_name("schema.sql").read_text())


def _create_sample_image(
    filename: str,
    bg_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    label: str,
    badge_text: str = "EVIDENCE",
) -> str:
    from PIL import Image, ImageDraw

    settings = get_settings()
    path = settings.upload_dir / filename
    if not path.exists():
        img = Image.new("RGB", (560, 400), bg_rgb)
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle([64, 54, 496, 346], radius=28, fill=accent_rgb, outline=(255, 255, 255), width=4)
        draw.rounded_rectangle([96, 92, 464, 152], radius=12, fill=(248, 250, 252))
        draw.text((114, 114), label[:32], fill=(15, 23, 42))
        draw.rounded_rectangle([96, 260, 240, 304], radius=10, fill=(15, 23, 42))
        draw.text((114, 275), badge_text[:16], fill=(224, 242, 254))
        img.save(path, format="PNG")
    return f"/uploads/{filename}"


def seed_demo_data() -> None:
    from app.services.vision import analyze_image_file

    with get_conn(write_lock=True) as conn:
        existing = conn.execute("SELECT COUNT(*) AS total FROM users").fetchone()["total"]
        if existing > 0:
            return

        ts = now_iso()
        t_minus_6h = (datetime.now(timezone.utc) - timedelta(hours=6)).isoformat()
        t_minus_4h = (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat()
        t_minus_2h = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        t_minus_1d = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        t_minus_20h = (datetime.now(timezone.utc) - timedelta(hours=20)).isoformat()

        campus_main = "11111111-1111-1111-1111-111111111111"
        campus_west = "22222222-2222-2222-2222-222222222222"
        conn.execute(
            "INSERT INTO campuses VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (campus_main, "Northbridge University Main Campus", "NBU-MAIN", "Cambridge", 42.3736, -71.1190, ts, ts),
        )
        conn.execute(
            "INSERT INTO campuses VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (campus_west, "Northbridge Medical & West Campus", "NBU-WEST", "Boston", 42.3370, -71.1045, ts, ts),
        )

        locations = [
            ("loc-lib", campus_main, "Science & Engineering Library", "LIB-01", "Academic Core", 42.3748, -71.1165),
            ("loc-stu", campus_main, "Student Union Commons", "STU-02", "Central Quad", 42.3729, -71.1198),
            ("loc-cs", campus_main, "Turing Computer Science Hall", "CS-04", "North Engineering", 42.3761, -71.1172),
            ("loc-rec", campus_main, "Campus Recreation Center", "REC-01", "West Athletics", 42.3714, -71.1235),
            ("loc-sec", campus_main, "Campus Security & Lost Property Desk", "SEC-00", "Main Gate", 42.3732, -71.1211),
            ("loc-med", campus_west, "Biomedical Research Pavilion", "MED-03", "West Plaza", 42.3376, -71.1038),
        ]
        for lid, cid, name, code, zone, lat, lng in locations:
            conn.execute(
                "INSERT INTO campus_locations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (lid, cid, name, code, zone, lat, lng, ts, ts),
            )

        student_id = "user-student-1"
        finder_id = "user-student-2"
        admin_id = "user-admin-1"
        super_id = "user-super-1"

        users = [
            (student_id, "alex.chen@northbridge.edu", hash_password("Detective123!"), "student", "Alex Chen", "NBU-2026-1042", "Computer Science", 145, 2, "Verified"),
            (finder_id, "maya.patel@northbridge.edu", hash_password("Detective123!"), "student", "Maya Patel", "NBU-2026-2189", "Electrical Engineering", 240, 5, "Guardian"),
            (admin_id, "security.admin@northbridge.edu", hash_password("Admin123!"), "campus_admin", "Officer Elena Vance", "STAFF-0041", "Campus Safety", 500, 18, "Authority"),
            (super_id, "super.admin@northbridge.edu", hash_password("Super123!"), "super_admin", "Director Marcus Cole", "STAFF-0001", "University Operations", 500, 25, "Authority"),
        ]
        for uid, email, pw_hash, role, full_name, sid, dept, karma, rec_cnt, tier in users:
            conn.execute(
                "INSERT INTO users VALUES (?, ?, ?, ?, 1, 1, ?, ?)",
                (uid, email, pw_hash, role, ts, ts),
            )
            conn.execute(
                "INSERT INTO profiles VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, 1, ?, ?, ?, ?, ?)",
                (new_uuid(), uid, campus_main, full_name, sid, "+1-555-0199", dept, karma, rec_cnt, tier, ts, ts),
            )

        settings = get_settings()
        img_wallet_lost = _create_sample_image("sample_wallet_lost.png", (24, 28, 36), (48, 56, 68), "BLACK LEATHER WALLET", "FRONT VIEW")
        img_wallet_lost_2 = _create_sample_image("sample_wallet_lost_2.png", (22, 32, 54), (38, 54, 88), "NAVY LINING DETAIL", "ANGLE 2")
        img_wallet_found = _create_sample_image("sample_wallet_found.png", (28, 32, 42), (52, 60, 74), "BLACK BIFOLD WALLET", "HELP DESK")
        img_laptop_lost = _create_sample_image("sample_laptop_lost.png", (210, 215, 224), (140, 148, 160), "SILVER MACBOOK PRO 14", "LOST ITEM")
        img_keys_found = _create_sample_image("sample_keys_found.png", (40, 58, 92), (200, 168, 72), "BLUE LANYARD + KEYS", "TURING HALL")
        img_headphones_lost = _create_sample_image("sample_headphones_lost.png", (30, 41, 59), (71, 85, 105), "SONY XM5 HEADPHONES", "COMMONS")

        lost_1 = "lost-wallet-1"
        lost_2 = "lost-laptop-2"
        lost_3 = "lost-headphones-3"
        conn.execute(
            """
            INSERT INTO lost_reports VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lost_1,
                student_id,
                campus_main,
                "loc-lib",
                "Black Leather Bifold Wallet",
                "Wallets",
                "Black pebbled leather bifold wallet left near the 2nd floor study carrels at Science & Engineering Library.",
                "Navy blue inner lining, brass guitar pick tucked in coin pocket, initials A.C. embossed inside",
                "Interior color: Navy blue; Hidden item: Brass guitar pick; Card inside: Transit metro card",
                "Science & Engineering Library (2nd Floor)",
                42.3748,
                -71.1165,
                t_minus_4h,
                "in_app",
                "Coffee voucher + $20 gratitude pledge",
                1,
                "Potential Match Found",
                0.92,
                0,
                t_minus_4h,
                ts,
            ),
        )
        conn.execute(
            """
            INSERT INTO lost_reports VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lost_2,
                student_id,
                campus_main,
                "loc-stu",
                "Silver MacBook Pro 14-inch",
                "Electronics",
                "Space silver MacBook Pro 14 inside a charcoal felt sleeve, left in Student Union Commons.",
                "Small teal hexagonal sticker on bottom case, braided USB-C cable inside sleeve",
                "Sticker: Teal hexagon; Wallpaper: Mountain ridge at dusk",
                "Student Union Commons (East Booths)",
                42.3729,
                -71.1198,
                t_minus_1d,
                "email_and_app",
                "Campus Coffee Gift Card",
                1,
                "Under Investigation",
                0.88,
                0,
                t_minus_1d,
                ts,
            ),
        )
        conn.execute(
            """
            INSERT INTO lost_reports VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lost_3,
                finder_id,
                campus_main,
                "loc-rec",
                "Charcoal Sony WH-1000XM5 Headphones",
                "Electronics",
                "Matte charcoal over-ear noise cancelling headphones in hard zip case.",
                "Small scratch near left hinge and spare airplane adapter in pouch",
                "Case pouch item: Two-prong airplane adapter; Left earcup mark: Tiny silver scuff",
                "Campus Recreation Center Lockers",
                42.3714,
                -71.1235,
                t_minus_6h,
                "in_app",
                "",
                1,
                "Under Investigation",
                0.76,
                0,
                t_minus_6h,
                ts,
            ),
        )

        found_1 = "found-wallet-1"
        found_2 = "found-keys-2"
        conn.execute(
            """
            INSERT INTO found_reports VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                found_1,
                finder_id,
                campus_main,
                "loc-lib",
                "Dark Leather Wallet",
                "Wallets",
                "Dark bifold leather wallet discovered on a study desk near the Science Library entrance.",
                "Contains a navy inner pocket, brass guitar pick, and a green transit metro card.",
                "Science & Engineering Library Help Desk",
                42.3746,
                -71.1167,
                t_minus_2h,
                "Good",
                "Science & Engineering Library Security Desk",
                "Potential Match Found",
                0,
                t_minus_2h,
                ts,
            ),
        )
        conn.execute(
            """
            INSERT INTO found_reports VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                found_2,
                finder_id,
                campus_main,
                "loc-cs",
                "Blue Campus Lanyard with Brass Keys",
                "Keys",
                "Navy lanyard carrying two brass keys and a metallic silver fob found outside Room 204.",
                "Keyring has a small engraved tag reading 'Lab B-12'.",
                "Turing Computer Science Hall",
                42.3761,
                -71.1172,
                t_minus_20h,
                "Good",
                "Campus Security & Lost Property Desk",
                "Under Investigation",
                0,
                t_minus_20h,
                ts,
            ),
        )

        sample_images = [
            ("img-lost-wallet-1", "lost", lost_1, None, settings.upload_dir / "sample_wallet_lost.png", img_wallet_lost, 1, 0, "Front exterior view", student_id),
            ("img-lost-wallet-2", "lost", lost_1, None, settings.upload_dir / "sample_wallet_lost_2.png", img_wallet_lost_2, 0, 1, "Navy interior lining angle", student_id),
            ("img-found-wallet-1", "found", None, found_1, settings.upload_dir / "sample_wallet_found.png", img_wallet_found, 1, 0, "Library desk intake photo", finder_id),
            ("img-lost-laptop-2", "lost", lost_2, None, settings.upload_dir / "sample_laptop_lost.png", img_laptop_lost, 1, 0, "MacBook Pro 14 in sleeve", student_id),
            ("img-found-keys-2", "found", None, found_2, settings.upload_dir / "sample_keys_found.png", img_keys_found, 1, 0, "Blue lanyard with brass keys", finder_id),
            ("img-lost-headphones-3", "lost", lost_3, None, settings.upload_dir / "sample_headphones_lost.png", img_headphones_lost, 1, 0, "Sony XM5 case view", finder_id),
        ]
        for img_id, rtype, l_id, f_id, path, url, is_primary, g_order, caption, up_by in sample_images:
            vision = analyze_image_file(path, hint_text=filename_hint(path.name), use_cloud_vision=False)
            conn.execute(
                "INSERT INTO item_images VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    img_id,
                    rtype,
                    l_id,
                    f_id,
                    str(path),
                    url,
                    is_primary,
                    g_order,
                    caption,
                    json.dumps(vision["detected_objects"]),
                    json.dumps(vision["visual_attributes"]),
                    ts,
                    ts,
                    up_by,
                ),
            )
            conn.execute(
                "INSERT INTO image_embeddings VALUES (?, ?, ?, ?, ?, ?)",
                (new_uuid(), img_id, vision["model_name"], json.dumps(vision["embedding"]), ts, ts),
            )

        inv_1 = "inv-wallet-1"
        conn.execute(
            "INSERT INTO investigations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                inv_1,
                lost_1,
                found_1,
                "active",
                "high",
                "High-confidence visual & contextual match between Alex Chen's lost black bifold wallet and the found wallet at Science Library (31m apart, 2.0h delta).",
                "ownership_verification_ready",
                json.dumps({"confidence": 91.4}),
                t_minus_2h,
                ts,
            ),
        )

        match_1 = "match-wallet-1"
        conn.execute(
            """
            INSERT INTO potential_matches VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                match_1,
                inv_1,
                lost_1,
                found_1,
                91.4,
                96.2,
                84.5,
                97.0,
                96.7,
                100.0,
                "Strong potential match",
                "Multi-angle visual scan (96.2%), shared descriptors (leather, bifold, wallet), 31.2m proximity, and 2.0h discovery delta.",
                json.dumps([
                    "Multi-angle photo scan (2x1 views)",
                    "Shared descriptors: bifold, leather, wallet",
                    "Campus proximity: 31.2m apart",
                    "Temporal delta: 2.0h",
                    "Exact category match: Wallets",
                ]),
                "pending",
                0,
                t_minus_2h,
                ts,
            ),
        )

        questions = [
            ("vq-1", match_1, "What color is the inner lining of the wallet?", "Navy blue", 1),
            ("vq-2", match_1, "Name one distinctive non-currency item tucked inside the wallet.", "Brass guitar pick", 2),
            ("vq-3", match_1, "What transit or membership card was inside the wallet?", "Transit metro card", 3),
        ]
        for qid, mid, qtext, exp, order in questions:
            conn.execute(
                "INSERT INTO verification_questions VALUES (?, ?, ?, ?, ?, ?, ?)",
                (qid, mid, qtext, exp, order, t_minus_2h, ts),
            )

        # Seed a privacy-safe relay message
        conn.execute(
            "INSERT INTO case_messages VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                new_uuid(),
                match_1,
                finder_id,
                "Finder (Verified)",
                "Turned the wallet in to the Science & Engineering Library front help desk right after finding it on floor 2.",
                0,
                t_minus_2h,
            ),
        )

        logs = [
            ("ObjectDetectionAgent", "Analyzed 2 lost angles & 1 found intake image; extracted 512-d embeddings and color/edge profiles", {"colors": ["black", "charcoal", "navy"], "category": "Wallets"}, 18),
            ("IntelligentMatchingAgent", "Scored candidate pool via multi-angle cosine similarity + weighted context scoring", {"top_score": 91.4, "candidates_evaluated": 2}, 14),
            ("ContextInvestigationAgent", "Verified spatial proximity (31.2m) and valid causal window (+2.0h)", {"distance_m": 31.2, "hours_delta": 2.0}, 11),
            ("OwnershipVerificationAgent", "Synthesized 3 private verification challenges from withheld evidence", {"question_count": 3}, 9),
            ("NotificationAgent", "Dispatched deduplicated real-time match alert to Alex Chen", {"channel": "in_app+sse"}, 6),
            ("RecoveryCoordinationAgent", "Prepared Science Library desk handover workflow pending verification", {"custody": "Science & Engineering Library Security Desk"}, 5),
        ]
        for agent, action, out, dur in logs:
            conn.execute(
                "INSERT INTO agent_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (new_uuid(), inv_1, agent, action, "completed", json.dumps(out), dur, t_minus_2h, ts),
            )

        conn.execute(
            "INSERT INTO notifications VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                new_uuid(),
                student_id,
                match_1,
                "Strong Match Found (91.4%): Black Leather Bifold Wallet",
                "AI Detective matched your wallet with a Science & Engineering Library submission. Complete private verification to unlock campus pickup.",
                "match_alert",
                "in_app",
                f"seed-{match_1}",
                0,
                t_minus_2h,
                ts,
            ),
        )


def filename_hint(name: str) -> str:
    return name.replace("_", " ").replace("-", " ").replace(".png", "")

import io
from datetime import datetime, timedelta, timezone

from PIL import Image


def _make_png_bytes(color=(30, 40, 60)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (240, 180), color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def _login(client, email: str, password: str):
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["user"]


CSRF = {"X-Detective-Request": "1"}


def test_health_and_demo_seed(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    campuses = client.get("/api/campuses").json()["campuses"]
    assert len(campuses) >= 2


def test_natural_language_search_parses_intent(client):
    res = client.get("/api/reports/lost?q=black+wallet+library+yesterday&smart=true")
    assert res.status_code == 200
    data = res.json()
    assert data["parsed_intent"]["categories"] == ["Wallets"]
    assert "black" in data["parsed_intent"]["colors"]
    assert "library" in data["parsed_intent"]["location_hints"]
    assert data["parsed_intent"]["timeframe_label"] == "Last 48h"
    assert len(data["items"]) >= 1


def test_multi_image_upload_and_langgraph_pipeline(client):
    _login(client, "alex.chen@northbridge.edu", "Detective123!")

    img1 = client.post(
        "/api/images/upload",
        headers=CSRF,
        data={"report_type": "lost", "hint_text": "navy backpack", "caption": "Front view"},
        files={"file": ("front.png", _make_png_bytes((25, 45, 95)), "image/png")},
    )
    assert img1.status_code == 201, img1.text
    img1_id = img1.json()["image_id"]

    img2 = client.post(
        "/api/images/upload",
        headers=CSRF,
        data={"report_type": "lost", "hint_text": "navy backpack pocket", "caption": "Side pocket"},
        files={"file": ("side.png", _make_png_bytes((30, 50, 100)), "image/png")},
    )
    assert img2.status_code == 201, img2.text
    img2_id = img2.json()["image_id"]

    lost_time = (datetime.now(timezone.utc) - timedelta(hours=3)).isoformat()
    lost_res = client.post(
        "/api/reports/lost",
        headers=CSRF,
        json={
            "item_name": "Navy Canvas Backpack",
            "category": "Bags",
            "description": "Navy canvas backpack with leather trim left at Turing Computer Science Hall.",
            "last_known_location": "Turing Computer Science Hall",
            "latitude": 42.3761,
            "longitude": -71.1172,
            "lost_at": lost_time,
            "distinguishing_characteristics": "Enamel rocket pin on top flap",
            "reward_pledge": "$15 cafe voucher",
            "image_ids": [img1_id, img2_id],
        },
    )
    assert lost_res.status_code == 201, lost_res.text
    assert len(lost_res.json()["investigation"]["agent_trace"]) == 6

    # Sign in as finder and submit matching found item
    _login(client, "maya.patel@northbridge.edu", "Detective123!")
    f_img = client.post(
        "/api/images/upload",
        headers=CSRF,
        data={"report_type": "found", "hint_text": "navy backpack"},
        files={"file": ("found_bag.png", _make_png_bytes((28, 48, 98)), "image/png")},
    )
    assert f_img.status_code == 201

    found_time = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    found_res = client.post(
        "/api/reports/found",
        headers=CSRF,
        json={
            "item_name": "Navy Backpack with Pin",
            "detected_category": "Bags",
            "description": "Navy canvas backpack with brown leather trim found near Turing Hall.",
            "private_identifying_details": "Enamel rocket pin on top flap and silver calculator inside",
            "discovery_location": "Turing Computer Science Hall Lobby",
            "latitude": 42.3760,
            "longitude": -71.1171,
            "found_at": found_time,
            "image_ids": [f_img.json()["image_id"]],
        },
    )
    assert found_res.status_code == 201, found_res.text
    inv = found_res.json()["investigation"]
    assert inv["top_match_id"] is not None
    assert inv["top_score"] >= 70.0


def test_relay_chat_pii_redaction_and_weight_simulator(client):
    _login(client, "alex.chen@northbridge.edu", "Detective123!")
    msg_res = client.post(
        "/api/investigations/matches/match-wallet-1/messages",
        headers=CSRF,
        json={"body": "Meet me or email alex.chen@northbridge.edu or call 555-234-5678"},
    )
    assert msg_res.status_code == 201, msg_res.text
    msg = msg_res.json()["message"]
    assert msg["redacted_pii"] is True
    assert "[redacted-email]" in msg["body"]
    assert "[redacted-phone]" in msg["body"]

    sim_res = client.post(
        "/api/investigations/matches/match-wallet-1/simulate-weights",
        headers=CSRF,
        json={
            "weight_image": 0.60,
            "weight_description": 0.20,
            "weight_location": 0.10,
            "weight_time": 0.05,
            "weight_category": 0.05,
        },
    )
    assert sim_res.status_code == 200
    assert "simulated_score" in sim_res.json()


def test_full_verification_qr_custody_pass_and_dual_handover(client):
    # 1. Owner starts verification & answers questions
    _login(client, "alex.chen@northbridge.edu", "Detective123!")
    act = client.post(
        "/api/investigations/matches/match-wallet-1/action",
        headers=CSRF,
        json={"action": "start_verification"},
    )
    assert act.status_code == 200

    sub = client.post(
        "/api/investigations/verification/match-wallet-1/submit",
        headers=CSRF,
        json={
            "answers": [
                {"question_id": "vq-1", "answer": "Navy blue"},
                {"question_id": "vq-2", "answer": "Brass guitar pick"},
                {"question_id": "vq-3", "answer": "Transit metro card"},
            ]
        },
    )
    assert sub.status_code == 201, sub.text
    assert sub.json()["passed"] is True

    # 2. Admin approves & schedules handover with QR Custody Pass
    _login(client, "security.admin@northbridge.edu", "Admin123!")
    rev = client.post(
        "/api/investigations/verification/match-wallet-1/admin-review",
        headers=CSRF,
        json={"decision": "approve", "notes": "Verified answers match custody log."},
    )
    assert rev.status_code == 200

    pickup_time = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
    sched = client.post(
        "/api/recovery/match-wallet-1/schedule",
        headers=CSRF,
        json={
            "custody_location": "Science & Engineering Library Security Desk",
            "scheduled_handover_at": pickup_time,
            "notes": "Bring student ID",
        },
    )
    assert sched.status_code == 201, sched.text
    recovery = sched.json()["recovery"]
    assert recovery["qr_token"].startswith("DET-QR-")
    qr_token = recovery["qr_token"]
    handover_code = recovery["handover_code"]

    # 3. Owner confirms using release code; Admin confirms using QR token
    _login(client, "alex.chen@northbridge.edu", "Detective123!")
    c1 = client.post(
        "/api/recovery/match-wallet-1/confirm",
        headers=CSRF,
        json={"role": "owner", "handover_code": handover_code},
    )
    assert c1.status_code == 200
    assert c1.json()["recovery"]["owner_confirmed"] == 1

    _login(client, "security.admin@northbridge.edu", "Admin123!")
    c2 = client.post(
        "/api/recovery/match-wallet-1/confirm",
        headers=CSRF,
        json={"role": "authority", "handover_code": qr_token},
    )
    assert c2.status_code == 200
    assert c2.json()["recovery"]["status"] == "Recovered"

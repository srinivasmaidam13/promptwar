from app.api.common import _audit
from app.core.config import get_settings
from app.core.security import (
    SESSION_COOKIE,
    SESSION_SECONDS,
    create_access_token,
    get_current_user,
    hash_password,
    rate_limit,
    verify_password,
)
from app.db.database import get_conn, new_uuid, now_iso
from app.models.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)
from fastapi import APIRouter, Depends, HTTPException, Request, Response

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        secure=not settings.is_local,
        max_age=SESSION_SECONDS,
        path="/",
    )


def _user_profile_payload(conn, user_id: str) -> dict:
    row = conn.execute(
        """
        SELECT u.id, u.email, u.role, u.email_verified, u.is_active,
               p.campus_id, p.full_name, p.student_id, p.phone, p.department,
               p.email_notifications, p.push_notifications,
               p.karma_points, p.verified_recoveries, p.trust_tier,
               c.name AS campus_name
        FROM users u
        LEFT JOIN profiles p ON p.user_id = u.id
        LEFT JOIN campuses c ON c.id = p.campus_id
        WHERE u.id = ?
        """,
        (user_id,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    data = dict(row)
    data["email_verified"] = bool(data["email_verified"])
    data["is_active"] = bool(data["is_active"])
    data["email_notifications"] = bool(data["email_notifications"])
    data["push_notifications"] = bool(data["push_notifications"])
    return data


@router.get("/demo-accounts")
def demo_accounts():
    settings = get_settings()
    if not (settings.demo_mode and settings.allow_demo_login):
        return {"enabled": False, "accounts": []}
    return {
        "enabled": True,
        "accounts": [
            {"role": "student", "label": "Alex Chen (Owner)", "email": "alex.chen@northbridge.edu", "password_hint": "Detective123!"},
            {"role": "student", "label": "Maya Patel (Finder)", "email": "maya.patel@northbridge.edu", "password_hint": "Detective123!"},
            {"role": "campus_admin", "label": "Officer Elena Vance (Admin)", "email": "security.admin@northbridge.edu", "password_hint": "Admin123!"},
            {"role": "super_admin", "label": "Director Marcus Cole (Super Admin)", "email": "super.admin@northbridge.edu", "password_hint": "Super123!"},
        ],
    }


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, request: Request, response: Response):
    rate_limit(f"register:{request.client.host if request.client else 'unknown'}", max_requests=10, window_seconds=60)
    email = payload.email.lower()
    ts = now_iso()
    uid = new_uuid()

    with get_conn(write_lock=True) as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Email is already registered")

        campus_id = payload.campus_id
        if not campus_id:
            row = conn.execute("SELECT id FROM campuses ORDER BY created_at LIMIT 1").fetchone()
            campus_id = row["id"] if row else None
        else:
            row = conn.execute("SELECT id FROM campuses WHERE id = ?", (campus_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=400, detail="Invalid campus_id")

        conn.execute(
            "INSERT INTO users VALUES (?, ?, ?, 'student', 1, 1, ?, ?)",
            (uid, email, hash_password(payload.password), ts, ts),
        )
        conn.execute(
            "INSERT INTO profiles VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, NULL, 1, 1, 100, 0, 'Trusted', ?, ?)",
            (new_uuid(), uid, campus_id, payload.full_name, payload.student_id, payload.department, ts, ts),
        )
        _audit(conn, uid, "user_registered", "user", uid, {"email": email}, request.client.host if request.client else None)
        profile = _user_profile_payload(conn, uid)

    token = create_access_token(uid)
    _set_auth_cookie(response, token)
    return {"user": profile, "token_type": "cookie"}


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response):
    rate_limit(f"login:{request.client.host if request.client else 'unknown'}", max_requests=25, window_seconds=60)
    email = payload.email.lower()
    with get_conn() as conn:
        row = conn.execute("SELECT id, password_hash, is_active FROM users WHERE email = ?", (email,)).fetchone()
        if not row or not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        if not row["is_active"]:
            raise HTTPException(status_code=403, detail="Account is deactivated")
        settings = get_settings()
        if row["id"] in {"user-student-1", "user-student-2", "user-admin-1", "user-super-1"} and not settings.demo_mode:
            raise HTTPException(status_code=403, detail="Demo accounts are disabled in production mode")
        profile = _user_profile_payload(conn, row["id"])

    token = create_access_token(row["id"])
    _set_auth_cookie(response, token)
    return {"user": profile, "token_type": "cookie"}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key=SESSION_COOKIE, path="/")
    return {"status": "signed_out"}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request):
    rate_limit(f"forgot:{request.client.host if request.client else 'unknown'}", max_requests=5, window_seconds=60)
    raise HTTPException(
        status_code=503,
        detail="Password reset email delivery is not configured on this local instance. Contact your campus administrator.",
    )


@router.get("/me")
def get_me(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        return {"user": _user_profile_payload(conn, user["id"])}


@router.patch("/me")
def update_me(payload: ProfileUpdateRequest, user: dict = Depends(get_current_user)):
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        with get_conn() as conn:
            return {"user": _user_profile_payload(conn, user["id"])}

    allowed_cols = {"full_name", "student_id", "phone", "department", "email_notifications", "push_notifications", "fcm_token"}
    fields = []
    values = []
    for k, v in updates.items():
        if k in allowed_cols:
            fields.append(f"{k} = ?")
            values.append(int(v) if isinstance(v, bool) else v)

    ts = now_iso()
    fields.append("updated_at = ?")
    values.extend([ts, user["id"]])

    with get_conn(write_lock=True) as conn:
        conn.execute(f"UPDATE profiles SET {', '.join(fields)} WHERE user_id = ?", values)
        return {"user": _user_profile_payload(conn, user["id"])}

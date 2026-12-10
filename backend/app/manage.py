import argparse
from app.core.config import get_settings
from app.core.security import hash_password
from app.db.database import get_conn, init_db, new_uuid, now_iso


def main() -> None:
    parser = argparse.ArgumentParser(description="Lost & Found Detective Pro management CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    c = sub.add_parser("add-campus")
    c.add_argument("--name", required=True)
    c.add_argument("--code", required=True)
    c.add_argument("--city", required=True)
    c.add_argument("--lat", type=float, required=True)
    c.add_argument("--lng", type=float, required=True)

    a = sub.add_parser("bootstrap-admin")
    a.add_argument("--email", required=True)
    a.add_argument("--password", required=True)
    a.add_argument("--name", required=True)
    a.add_argument("--role", choices=["campus_admin", "super_admin"], default="campus_admin")

    args = parser.parse_args()
    init_db()
    ts = now_iso()

    if args.cmd == "add-campus":
        with get_conn(write_lock=True) as conn:
            conn.execute(
                "INSERT INTO campuses VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (new_uuid(), args.name, args.code, args.city, args.lat, args.lng, ts, ts),
            )
        print(f"Added campus {args.name} ({args.code})")
    elif args.cmd == "bootstrap-admin":
        uid = new_uuid()
        with get_conn(write_lock=True) as conn:
            conn.execute(
                "INSERT INTO users VALUES (?, ?, ?, ?, 1, 1, ?, ?)",
                (uid, args.email.lower(), hash_password(args.password), args.role, ts, ts),
            )
            conn.execute(
                "INSERT INTO profiles VALUES (?, ?, NULL, ?, 'STAFF', NULL, 'Administration', NULL, NULL, 1, 1, 500, 0, 'Authority', ?, ?)",
                (new_uuid(), uid, args.name, ts, ts),
            )
        print(f"Bootstrapped {args.role} account {args.email}")


if __name__ == "__main__":
    main()

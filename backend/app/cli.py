"""Administrative commands, run inside the backend container.

docker compose exec backend python -m app.cli wait-for-db
docker compose exec -it backend python -m app.cli reset-password admin
docker compose exec backend python -m app.cli run-retention
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
import time

from sqlalchemy import select, text

from app.db import get_engine, get_sessionmaker


def wait_for_db(timeout: float = 90) -> None:
    deadline = time.monotonic() + timeout
    while True:
        try:
            with get_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except Exception as e:  # noqa: BLE001
            if time.monotonic() > deadline:
                print(f"Database not reachable after {timeout:.0f}s: {type(e).__name__}", file=sys.stderr)
                sys.exit(1)
            print("Waiting for the database...", file=sys.stderr)
            time.sleep(2)


def reset_password(username: str) -> None:
    from app.auth import revoke_user_sessions
    from app.models import AdminUser
    from app.security.passwords import MIN_PASSWORD_LENGTH, hash_password

    password = os.environ.get("NEW_PASSWORD") or getpass.getpass("New password: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        sys.exit(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    with get_sessionmaker()() as db:
        user = db.scalar(select(AdminUser).where(AdminUser.username == username))
        if user is None:
            user = AdminUser(username=username, password_hash=hash_password(password))
            db.add(user)
            print(f"Created administrator {username!r}")
        else:
            user.password_hash = hash_password(password)
            db.flush()
            revoke_user_sessions(db, user.id)
            print(f"Password for {username!r} changed; all sessions were signed out")
        db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("wait-for-db")
    rp = sub.add_parser("reset-password", help="Set (or create) the administrator password")
    rp.add_argument("username")
    sub.add_parser("run-retention", help="Delete check history older than the retention period now")
    args = parser.parse_args()
    if args.cmd == "wait-for-db":
        wait_for_db()
    elif args.cmd == "reset-password":
        reset_password(args.username)
    elif args.cmd == "run-retention":
        from app.retention import run_retention

        with get_sessionmaker()() as db:
            print(run_retention(db))


if __name__ == "__main__":
    main()

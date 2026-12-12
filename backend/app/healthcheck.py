"""Container health checks: ``python -m app.healthcheck api|worker``.

* api: the API answers /api/ready (database reachable and migrated).
* worker: the worker wrote a heartbeat within the last two minutes.
"""

from __future__ import annotations

import sys
import urllib.request
from datetime import timedelta


def check_api() -> bool:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8000/api/ready", timeout=5) as r:
            return bool(r.status == 200)
    except OSError:
        return False


def check_worker() -> bool:
    from app.db import get_sessionmaker, utcnow
    from app.models import ApplicationSettings

    try:
        with get_sessionmaker()() as s:
            row = s.get(ApplicationSettings, 1)
            return bool(row and row.worker_heartbeat_at and row.worker_heartbeat_at > utcnow() - timedelta(minutes=2))
    except Exception:  # noqa: BLE001
        return False


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "api"
    ok = check_worker() if target == "worker" else check_api()
    sys.exit(0 if ok else 1)

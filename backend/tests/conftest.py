"""Test fixtures.

Tests need a PostgreSQL database (the scheduler relies on ``SKIP LOCKED`` and
partial unique indexes). Set ``TEST_DATABASE_URL``; the schema is created by
running the real Alembic migrations, so migrations are tested too.

Outbound HTTP tests use a local threaded HTTP server on 127.0.0.1 - never the
public internet. 127.0.0.0/8 is allowlisted for these tests only.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

os.environ.setdefault("TEST_DATABASE_URL", "postgresql+psycopg://postgres@localhost:55432/apiwatch_test")
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
os.environ["ENVIRONMENT"] = "test"
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="apiwatch-test-")
os.environ["ENCRYPTION_KEY"] = "test-encryption-key-not-for-production"
os.environ["ALLOWED_PRIVATE_CIDRS"] = "127.0.0.0/8"
os.environ["AUTH_ENABLED"] = "false"
os.environ["API_RATE_LIMIT_PER_MINUTE"] = "100000"
os.environ["RETRY_DELAY_SECONDS"] = "30"

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.config import get_settings
from app.db import get_engine, get_sessionmaker

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.fixture(scope="session", autouse=True)
def migrated_db() -> Iterator[None]:
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "alembic"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


TABLES = (
    "notification_events, monitor_notification_channels, notification_channels, response_baselines, "
    "incidents, monitor_checks, monitors, admin_sessions, admin_users, audit_events, application_settings"
)


@pytest.fixture(autouse=True)
def clean_db(migrated_db: None) -> Iterator[None]:
    with get_engine().begin() as conn:
        conn.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))
    from app.models import ApplicationSettings

    with get_sessionmaker()() as s:
        s.add(ApplicationSettings(id=1))
        s.commit()
    from app.ratelimit import limiter

    limiter.reset()
    settings = get_settings()
    saved = settings.model_dump()
    yield
    for k, v in saved.items():
        setattr(settings, k, v)


@pytest.fixture
def db() -> Iterator[Any]:
    session = get_sessionmaker()()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client() -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c


# --- Local HTTP test server -------------------------------------------------


@dataclass
class Route:
    status: int = 200
    body: bytes = b'{"ok": true}'
    content_type: str = "application/json"
    delay: float = 0.0
    headers: dict[str, str] = field(default_factory=dict)


class TestServer:
    def __init__(self) -> None:
        self.routes: dict[str, Route] = {}
        self.requests: list[dict[str, Any]] = []
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: Any) -> None:
                pass

            def _handle(self) -> None:
                length = int(self.headers.get("content-length") or 0)
                body = self.rfile.read(length) if length else b""
                server.requests.append(
                    {"method": self.command, "path": self.path, "headers": dict(self.headers), "body": body}
                )
                route = server.routes.get(self.path.split("?")[0], Route(status=404, body=b"not found"))
                if route.delay:
                    time.sleep(route.delay)
                try:
                    self.send_response(route.status)
                    self.send_header("Content-Type", route.content_type)
                    self.send_header("Content-Length", str(len(route.body)))
                    for k, v in route.headers.items():
                        self.send_header(k, v)
                    self.end_headers()
                    if self.command != "HEAD":
                        self.wfile.write(route.body)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = do_OPTIONS = _handle

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def url(self, path: str = "/") -> str:
        return f"http://127.0.0.1:{self.port}{path}"

    def set(self, path: str, **kwargs: Any) -> None:
        if "json" in kwargs:
            kwargs["body"] = json.dumps(kwargs.pop("json")).encode()
        self.routes[path] = Route(**kwargs)

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


@pytest.fixture
def server() -> Iterator[TestServer]:
    s = TestServer()
    s.set("/ok", json={"status": "ok"})
    yield s
    s.close()


def make_monitor(client: TestClient, url: str, **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"name": "Test API", "url": url, "interval_seconds": 60, "timeout_seconds": 5}
    payload.update(overrides)
    r = client.post("/api/monitors", json=payload)
    assert r.status_code == 201, r.text
    return r.json()

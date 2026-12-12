"""Retention cleanup, TLS certificate inspection, assertions and the worker loop."""

import asyncio
import datetime as dt
import ssl
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from sqlalchemy import func, select

from app.db import utcnow
from app.models import Incident, Monitor, MonitorCheck, NotificationEvent
from app.monitoring.assertions import fingerprint_response, parse_status_ranges, status_matches
from app.monitoring.checker import CheckOutcome
from app.monitoring.engine import record_outcome
from app.monitoring.ssl_check import CertificateInfo, inspect_certificate
from app.retention import run_retention
from app.worker import Worker
from tests.conftest import make_monitor

# --- Retention -----------------------------------------------------------------


def test_retention_deletes_only_old_results(client, server, db):
    m = make_monitor(client, server.url("/ok"), retries=0)
    server.set("/ok", status=500)
    client.post(f"/api/monitors/{m['id']}/check")  # opens an incident
    old = utcnow() - dt.timedelta(days=100)
    db.add_all([MonitorCheck(monitor_id=m["id"], checked_at=old, success=True, response_time_ms=5) for _ in range(3)])
    db.commit()
    result = run_retention(db, retention_days=90)
    assert result["checks"] == 3
    assert db.scalar(select(func.count(MonitorCheck.id))) == 1
    assert db.scalar(select(func.count(Incident.id)).where(Incident.status == "open")) == 1
    assert db.get(Monitor, m["id"]) is not None


def test_retention_keeps_pending_notifications(client, db):
    ch = client.post(
        "/api/notifications", json={"name": "h", "type": "webhook", "config": {"url": "https://example.com/h"}}
    ).json()
    old = utcnow() - dt.timedelta(days=400)
    db.add_all(
        [
            NotificationEvent(
                channel_id=ch["id"],
                event_type="test",
                title="t",
                message="m",
                payload={},
                dedupe_key="a",
                status="sent",
                created_at=old,
            ),
            NotificationEvent(
                channel_id=ch["id"],
                event_type="test",
                title="t",
                message="m",
                payload={},
                dedupe_key="b",
                status="pending",
                created_at=old,
            ),
        ]
    )
    db.commit()
    run_retention(db, retention_days=30)
    assert [e.dedupe_key for e in db.scalars(select(NotificationEvent)).all()] == ["b"]


# --- Assertions ------------------------------------------------------------------


def test_status_parsing():
    assert parse_status_ranges("200, 201-204, 3xx") == [(200, 200), (201, 204), (300, 399)]
    assert status_matches(302, "3xx") and not status_matches(404, "200-299")
    for bad in ["", "abc", "99", "600", "300-200", "2xxx"]:
        with pytest.raises(ValueError):
            parse_status_ranges(bad)


def test_fingerprint_normalisation():
    a, _ = fingerprint_response(b'{"b": 1, "a": {"ts": 1, "x": 2}}', "application/json", [], ["ts"])
    b, _ = fingerprint_response(b'{"a": {"x": 2, "ts": 99}, "b": 1}', "application/json", [], ["ts"])
    c, _ = fingerprint_response(b'{"a": {"x": 3}, "b": 1}', "application/json", [], ["ts"])
    assert a == b != c
    d, _ = fingerprint_response(b'{"meta": {"ts": 1}, "ts": 5, "v": 1}', None, [], ["meta.ts"])
    e, _ = fingerprint_response(b'{"meta": {"ts": 2}, "ts": 5, "v": 1}', None, [], ["meta.ts"])
    assert d == e
    _f, sel = fingerprint_response(b'{"items": [{"id": 7}], "now": 1}', None, ["items[0].id", "missing"], [])
    assert sel == {"items[0].id": 7, "missing": None}
    t1, _ = fingerprint_response(b"hello   world\n", "text/plain", [], [])
    t2, _ = fingerprint_response(b"hello world", "text/plain", [], [])
    assert t1 == t2


# --- TLS certificate inspection -----------------------------------------------


@pytest.fixture
def tls_server():
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    expires = dt.datetime.now(dt.UTC).replace(microsecond=0) + dt.timedelta(days=5)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(dt.datetime.now(dt.UTC) - dt.timedelta(days=1))
        .not_valid_after(expires)
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost")]), critical=False)
        .sign(key, hashes.SHA256())
    )
    tmp = Path(tempfile.mkdtemp())
    (tmp / "c.pem").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (tmp / "k.pem").write_bytes(
        key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    )

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()

        def log_message(self, *a):
            pass

    httpd = HTTPServer(("127.0.0.1", 0), H)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(tmp / "c.pem", tmp / "k.pem")
    httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    yield httpd.server_address[1], expires
    httpd.shutdown()


def test_self_signed_certificate_reported(tls_server):
    port, expires = tls_server
    info = inspect_certificate("localhost", "127.0.0.1", port, timeout=5)
    assert info.valid is False
    assert "verification failed" in info.error.lower()
    assert info.expires_at == expires
    assert "CN=localhost" in info.issuer


def test_https_check_with_untrusted_cert_fails_with_ssl_category(tls_server):
    from app.monitoring.checker import MonitorSpec, run_check

    port, _ = tls_server

    async def resolver(host, port):
        return ["127.0.0.1"]

    o = asyncio.run(
        run_check(MonitorSpec(id=1, url=f"https://localhost.test:{port}/", ssl_due=True), resolver=resolver)
    )
    assert not o.success and o.error_category == "ssl"
    assert o.certificate is not None and o.certificate.valid is False


def test_ssl_expiry_notification_thresholds(client, server, db):
    client.post("/api/notifications", json={"name": "h", "type": "webhook", "config": {"url": server.url("/h")}})
    m = make_monitor(client, server.url("/ok"))
    expires = utcnow() + dt.timedelta(days=6, hours=12)
    for _ in range(2):
        outcome = CheckOutcome(
            checked_at=utcnow(),
            success=True,
            status_code=200,
            response_time_ms=1,
            certificate=CertificateInfo(True, expires, "CN=Test CA", "CN=api", None),
        )
        record_outcome(db, m["id"], outcome, manual=False)
        db.commit()
    events = db.scalars(select(NotificationEvent).where(NotificationEvent.event_type == "ssl_expiry")).all()
    assert len(events) == 1  # deduplicated per certificate + threshold
    assert "6 days" in events[0].title
    mon = db.get(Monitor, m["id"])
    assert mon.ssl_issuer == "CN=Test CA" and mon.ssl_valid is True


# --- Worker --------------------------------------------------------------------


def test_worker_checks_due_monitors(client, server, db):
    good = make_monitor(client, server.url("/ok"), name="good")
    server.set("/down", status=502)
    bad = make_monitor(client, server.url("/down"), name="bad", retries=0)

    async def run_once():
        w = Worker()
        await w._schedule_tick()
        await asyncio.gather(*w.in_flight)
        await w._maintenance_tick()

    asyncio.run(run_once())
    db.expire_all()
    assert db.get(Monitor, good["id"]).status == "up"
    assert db.get(Monitor, bad["id"]).status == "down"
    assert db.get(Monitor, good["id"]).lease_until is None
    assert db.scalar(select(func.count(MonitorCheck.id))) == 2
    assert db.scalar(select(func.count(Incident.id))) == 1
    # Nothing is due now, so a second tick does nothing.
    asyncio.run(run_once())
    assert db.scalar(select(func.count(MonitorCheck.id))) == 2


def test_worker_bounded_concurrency(client, server, db):
    from app.config import get_settings

    get_settings().worker_max_concurrency = 2
    for i in range(5):
        make_monitor(client, server.url("/ok"), name=f"m{i}")

    async def tick():
        w = Worker()
        await w._schedule_tick()
        n = len(w.in_flight)
        await asyncio.gather(*w.in_flight)
        return n

    assert asyncio.run(tick()) == 2


def test_worker_survives_failing_monitor(client, server, db, monkeypatch):
    make_monitor(client, server.url("/ok"))

    async def boom(spec, **kw):
        raise RuntimeError("unexpected")

    monkeypatch.setattr("app.worker.run_check", boom)

    async def tick():
        w = Worker()
        await w._schedule_tick()
        await asyncio.gather(*w.in_flight)  # must not raise

    asyncio.run(tick())

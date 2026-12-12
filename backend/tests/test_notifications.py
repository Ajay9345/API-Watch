"""Channel management, secret handling, delivery, retries, rate limiting and providers."""

import asyncio
import hashlib
import hmac
import json
import socket
import time

import httpx
import pytest
from sqlalchemy import select

from app.config import get_settings
from app.db import utcnow
from app.models import NotificationChannel, NotificationEvent
from app.notifications.dispatcher import dispatch_pending
from app.notifications.providers import Message, NotificationError, send
from tests.conftest import make_monitor

MSG = Message(event_type="monitor_down", title="[Down] API", text="API is down", payload={"event": "monitor_down"})


def create(client, **body):
    r = client.post("/api/notifications", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_secrets_never_returned_and_encrypted(client, db):
    ch = create(
        client,
        name="Ops Telegram",
        type="telegram",
        config={"bot_token": "123456:ABCsecretTOKEN", "chat_id": "42"},
    )
    assert ch["config"]["bot_token"] is None
    assert ch["secrets_set"]["bot_token"] is True
    assert ch["config"]["chat_id"] == "42"
    assert "ABCsecretTOKEN" not in client.get("/api/notifications").text
    row = db.get(NotificationChannel, ch["id"])
    assert "ABCsecretTOKEN" not in row.config_encrypted


def test_webhook_url_is_masked_to_host(client):
    ch = create(
        client, name="Slack", type="slack", config={"webhook_url": "https://hooks.slack.com/services/T/B/SECRET"}
    )
    assert ch["config"]["webhook_url"] == "https://hooks.slack.com/********"


def test_update_keeps_secret_when_omitted(client, db):
    ch = create(client, name="tg", type="telegram", config={"bot_token": "1:abc", "chat_id": "1"})
    r = client.put(
        f"/api/notifications/{ch['id']}",
        json={"name": "tg2", "config": {"chat_id": "2"}, "events": ["monitor_down"], "enabled": True},
    )
    assert r.status_code == 200, r.text
    from app.security.crypto import decrypt_json

    db.expire_all()
    cfg = decrypt_json(db.get(NotificationChannel, ch["id"]).config_encrypted)
    assert cfg == {"bot_token": "1:abc", "chat_id": "2"}


def test_invalid_configs_rejected(client):
    bad = [
        {"type": "email", "config": {"host": "smtp", "from_address": "nope", "to_addresses": ["a@b.co"]}},
        {"type": "email", "config": {"host": "smtp", "from_address": "a@b.co", "to_addresses": []}},
        {"type": "telegram", "config": {"bot_token": "bad token", "chat_id": "1"}},
        {"type": "discord", "config": {"webhook_url": "http://discord.com/api/webhooks/x"}},
        {"type": "webhook", "config": {"url": "http://169.254.169.254/"}},
        {"type": "pagerduty", "config": {}},
    ]
    for body in bad:
        r = client.post("/api/notifications", json={"name": "x", **body})
        assert r.status_code == 422, body


def test_delete_channel(client):
    ch = create(client, name="x", type="webhook", config={"url": "https://example.com/hook"})
    assert client.delete(f"/api/notifications/{ch['id']}").status_code == 204
    assert client.get(f"/api/notifications/{ch['id']}").status_code == 404


def test_generic_webhook_test_send_with_signature(client, server):
    server.set("/hook", status=204, body=b"")
    ch = create(client, name="hook", type="webhook", config={"url": server.url("/hook"), "secret": "s3cret"})
    r = client.post(f"/api/notifications/{ch['id']}/test")
    assert r.json() == {"success": True, "error": None}
    req = server.requests[-1]
    body = json.loads(req["body"])
    assert body["event"] == "test"
    expected = hmac.new(b"s3cret", req["body"], hashlib.sha256).hexdigest()
    assert req["headers"]["X-APIWatch-Signature"] == f"sha256={expected}"
    history = client.get("/api/notifications/events").json()
    assert history["items"][0]["status"] == "sent"


def test_test_send_failure_reported(client, server):
    server.set("/hook", status=500)
    ch = create(client, name="hook", type="webhook", config={"url": server.url("/hook")})
    r = client.post(f"/api/notifications/{ch['id']}/test").json()
    assert r["success"] is False and "HTTP 500" in r["error"]


def _down_event(client, server, db):
    ch = create(client, name="hook", type="webhook", config={"url": server.url("/hook")})
    server.set("/fail", status=500)
    m = make_monitor(client, server.url("/fail"), retries=0)
    client.post(f"/api/monitors/{m['id']}/check")
    return ch, m


def test_dispatch_delivers_down_notification(client, server, db):
    server.set("/hook", status=200)
    _down_event(client, server, db)
    assert asyncio.run(dispatch_pending()) == 1
    ev = db.scalars(select(NotificationEvent)).one()
    assert ev.status == "sent" and ev.attempts == 1
    payload = json.loads(next(r for r in server.requests if r["path"] == "/hook")["body"])
    assert payload["event"] == "monitor_down" and payload["monitor"]["name"] == "Test API"


def test_dispatch_retries_transient_failure(client, server, db):
    server.set("/hook", status=503)
    _down_event(client, server, db)
    asyncio.run(dispatch_pending())
    ev = db.scalars(select(NotificationEvent)).one()
    assert ev.status == "pending" and ev.attempts == 1 and ev.next_attempt_at > utcnow()
    assert "503" in ev.last_error
    # Make it due again and succeed.
    ev.next_attempt_at = utcnow()
    db.commit()
    server.set("/hook", status=200)
    asyncio.run(dispatch_pending())
    db.expire_all()
    ev = db.scalars(select(NotificationEvent)).one()
    assert ev.status == "sent" and ev.attempts == 2


def test_dispatch_permanent_failure(client, server, db):
    server.set("/hook", status=404)
    _down_event(client, server, db)
    asyncio.run(dispatch_pending())
    assert db.scalars(select(NotificationEvent)).one().status == "failed"


def test_disabled_channel_suppressed(client, server, db):
    ch, _ = _down_event(client, server, db)
    client.put(
        f"/api/notifications/{ch['id']}",
        json={"name": "hook", "enabled": False, "config": {"url": server.url("/hook")}, "events": ["monitor_down"]},
    )
    asyncio.run(dispatch_pending())
    assert db.scalars(select(NotificationEvent)).one().status == "suppressed"


def test_rate_limit_delays_delivery(client, server, db):
    get_settings().notification_rate_limit_per_minute = 1
    server.set("/hook", status=200)
    ch = create(client, name="hook", type="webhook", config={"url": server.url("/hook")}, events=["monitor_down"])
    for i in range(3):
        db.add(
            NotificationEvent(
                channel_id=ch["id"], event_type="monitor_down", title="t", message="m", payload={}, dedupe_key=f"k{i}"
            )
        )
    db.commit()
    asyncio.run(dispatch_pending())
    statuses = sorted(e.status for e in db.scalars(select(NotificationEvent)).all())
    assert statuses == ["pending", "pending", "sent"]


def test_event_filtering_per_channel(client, server, db):
    create(
        client, name="only-recovery", type="webhook", config={"url": server.url("/hook")}, events=["monitor_recovered"]
    )
    _down_event(client, server, db)  # creates a second channel with default events
    events = db.scalars(select(NotificationEvent)).all()
    assert len(events) == 1 and events[0].channel.name == "hook"


def test_channel_scoped_to_selected_monitors(client, server, db):
    ch = create(client, name="scoped", type="webhook", config={"url": server.url("/hook")}, apply_to_all_monitors=False)
    server.set("/fail", status=500)
    a = make_monitor(client, server.url("/fail"), retries=0, name="a", notification_channel_ids=[ch["id"]])
    b = make_monitor(client, server.url("/fail"), retries=0, name="b")
    client.post(f"/api/monitors/{a['id']}/check")
    client.post(f"/api/monitors/{b['id']}/check")
    assert [e.monitor_id for e in db.scalars(select(NotificationEvent)).all()] == [a["id"]]


# --- Providers with mocked transports ----------------------------------------


async def public_resolver(host, port):
    return ["93.184.216.34"]


def capture_transport(status=200):
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json={"ok": True})

    return httpx.MockTransport(handler), seen


def test_telegram_provider():
    transport, seen = capture_transport()
    asyncio.run(
        send("telegram", {"bot_token": "123:abc", "chat_id": "99"}, MSG, resolver=public_resolver, transport=transport)
    )
    req = seen[0]
    assert req.headers["host"] == "api.telegram.org"
    assert req.url.path == "/bot123:abc/sendMessage"
    assert json.loads(req.content)["chat_id"] == "99"


def test_discord_and_slack_providers():
    for kind, key in [("discord", "content"), ("slack", "text")]:
        transport, seen = capture_transport()
        url = "https://hooks.example.com/abc"
        asyncio.run(send(kind, {"webhook_url": url}, MSG, resolver=public_resolver, transport=transport))
        assert "[Down] API" in json.loads(seen[0].content)[key]


def test_provider_error_is_sanitized():
    transport, _ = capture_transport(status=401)
    with pytest.raises(NotificationError) as e:
        asyncio.run(
            send(
                "telegram", {"bot_token": "123:abc", "chat_id": "1"}, MSG, resolver=public_resolver, transport=transport
            )
        )
    assert "abc" not in str(e.value) and e.value.transient is False


def test_smtp_email_delivery():
    from aiosmtpd.controller import Controller

    received = []

    class Handler:
        async def handle_DATA(self, server, session, envelope):
            received.append(envelope)
            return "250 OK"

    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    controller = Controller(Handler(), hostname="127.0.0.1", port=port)
    controller.start()
    try:
        cfg = {
            "host": "127.0.0.1",
            "port": port,
            "security": "none",
            "from_address": "apiwatch@example.com",
            "to_addresses": ["ops@example.com"],
        }
        asyncio.run(send("email", cfg, MSG))
        for _ in range(20):
            if received:
                break
            time.sleep(0.05)
        assert received[0].rcpt_tos == ["ops@example.com"]
        assert b"Subject: [Down] API" in received[0].content
    finally:
        controller.stop()


def test_smtp_connection_failure_is_transient():
    cfg = {
        "host": "127.0.0.1",
        "port": 1,
        "security": "none",
        "from_address": "a@example.com",
        "to_addresses": ["b@example.com"],
    }
    with pytest.raises(NotificationError) as e:
        asyncio.run(send("email", cfg, MSG))
    assert e.value.transient

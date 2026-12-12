"""Status transitions, retries, incidents, change detection and scheduling."""

from datetime import timedelta

from sqlalchemy import func, select

from app.db import utcnow
from app.models import Incident, Monitor, MonitorCheck, NotificationEvent
from app.monitoring.checker import CheckOutcome
from app.monitoring.engine import complete_scheduled_check, next_check_time, record_outcome
from app.monitoring.scheduler import claim_due_monitors
from tests.conftest import make_monitor


def ok(ms=50, **kw):
    return CheckOutcome(checked_at=utcnow(), success=True, status_code=200, response_time_ms=ms, **kw)


def fail(category="http_status", code=500):
    return CheckOutcome(
        checked_at=utcnow(), success=False, status_code=code, error_category=category, error_message="boom"
    )


def apply(db, mid, outcome, manual=False):
    record_outcome(db, mid, outcome, manual=manual)
    db.commit()
    db.expire_all()
    return db.get(Monitor, mid)


def incidents(db, mid, **filters):
    q = select(Incident).where(Incident.monitor_id == mid)
    for k, v in filters.items():
        q = q.where(getattr(Incident, k) == v)
    return db.scalars(q).all()


def test_retry_before_incident(client, server, db):
    mid = make_monitor(client, server.url("/ok"), retries=2)["id"]
    m = apply(db, mid, ok())
    assert m.status == "up"
    m = apply(db, mid, fail())
    assert m.status == "up" and m.consecutive_failures == 1
    assert not incidents(db, mid)
    m = apply(db, mid, fail())
    assert m.status == "up" and not incidents(db, mid)
    m = apply(db, mid, fail())
    assert m.status == "down"
    [inc] = incidents(db, mid)
    assert inc.status == "open" and inc.type == "unexpected_status" and inc.failure_count == 3


def test_no_duplicate_incidents_and_recovery(client, server, db):
    mid = make_monitor(client, server.url("/ok"), retries=0)["id"]
    for _ in range(5):
        apply(db, mid, fail("timeout", None))
    [inc] = incidents(db, mid)
    assert inc.type == "timeout" and inc.failure_count == 5
    m = apply(db, mid, ok())
    assert m.status == "up"
    db.refresh(inc)
    assert inc.status == "resolved" and inc.resolution == "automatic" and inc.resolved_at is not None
    # A new outage opens a new incident.
    apply(db, mid, fail("dns", None))
    assert len(incidents(db, mid)) == 2
    assert len(incidents(db, mid, status="open")) == 1


def test_incident_type_mapping(client, server, db):
    for category, expected in [
        ("dns", "dns_failure"),
        ("ssl", "ssl_failure"),
        ("assertion", "assertion_failure"),
        ("connection_refused", "unavailable"),
    ]:
        mid = make_monitor(client, server.url("/ok"), retries=0, name=category)["id"]
        apply(db, mid, fail(category, None))
        assert incidents(db, mid)[0].type == expected


def test_slow_response_is_degraded(client, server, db):
    mid = make_monitor(client, server.url("/ok"), degraded_threshold_ms=100)["id"]
    assert apply(db, mid, ok(ms=50)).status == "up"
    assert apply(db, mid, ok(ms=500)).status == "degraded"
    assert apply(db, mid, ok(ms=50)).status == "up"


def test_change_detection_incident(client, server, db):
    mid = make_monitor(client, server.url("/ok"), change_detection_enabled=True)["id"]
    m = apply(db, mid, ok(fingerprint="aaa"))
    assert m.status == "up" and m.baseline.fingerprint == "aaa"
    m = apply(db, mid, ok(fingerprint="bbb"))
    assert m.status == "degraded" and m.content_changed
    [inc] = incidents(db, mid, condition="content")
    assert inc.type == "content_changed" and inc.status == "open"
    apply(db, mid, ok(fingerprint="bbb"))
    assert len(incidents(db, mid, condition="content")) == 1
    m = apply(db, mid, ok(fingerprint="aaa"))
    assert m.status == "up"
    db.refresh(inc)
    assert inc.status == "resolved"


def test_change_detection_with_json_paths_end_to_end(client, server, db):
    server.set("/price", json={"price": 10, "generated_at": "now"})
    m = make_monitor(client, server.url("/price"), change_detection_enabled=True, change_json_paths=["price"])
    client.post(f"/api/monitors/{m['id']}/check")
    server.set("/price", json={"price": 10, "generated_at": "later"})
    assert client.post(f"/api/monitors/{m['id']}/check").json()["content_changed"] is False
    server.set("/price", json={"price": 12, "generated_at": "later"})
    assert client.post(f"/api/monitors/{m['id']}/check").json()["content_changed"] is True
    inc = client.get("/api/incidents", params={"monitor_id": m["id"]}).json()["items"][0]
    assert inc["type"] == "content_changed"
    assert "price: 10 -> 12" in inc["error_message"]


def test_next_check_time_skips_missed_runs(client, server, db):
    mid = make_monitor(client, server.url("/ok"), interval_seconds=60, retries=1)["id"]
    m = db.get(Monitor, mid)
    now = utcnow()
    m.next_check_at = now - timedelta(hours=5)  # e.g. worker was down for 5 hours
    m.consecutive_failures = 0
    assert next_check_time(m, ok(), now) == now + timedelta(seconds=60)
    m.next_check_at = now
    assert next_check_time(m, ok(), now) == now + timedelta(seconds=60)
    m.consecutive_failures = 1  # unconfirmed failure -> quick retry
    assert next_check_time(m, fail(), now) == now + timedelta(seconds=30)


def test_claim_respects_lease_paused_and_limit(client, server, db):
    ids = [make_monitor(client, server.url("/ok"), name=f"m{i}")["id"] for i in range(5)]
    client.post(f"/api/monitors/{ids[0]}/pause")
    first = claim_due_monitors(limit=3)
    assert len(first) == 3
    assert ids[0] not in [w.monitor_id for w in first]
    second = claim_due_monitors(limit=10)
    assert len(second) == 1  # the others are leased
    assert not {w.monitor_id for w in first} & {w.monitor_id for w in second}
    assert claim_due_monitors(limit=10) == []
    # An expired lease (crashed worker) makes the monitor claimable again.
    db.get(Monitor, first[0].monitor_id).lease_until = utcnow() - timedelta(seconds=1)
    db.commit()
    assert [w.monitor_id for w in claim_due_monitors(limit=10)] == [first[0].monitor_id]


def test_complete_scheduled_check_releases_lease(client, server, db):
    mid = make_monitor(client, server.url("/ok"))["id"]
    [_work] = claim_due_monitors(limit=1)
    complete_scheduled_check(db, mid, ok())
    db.commit()
    db.expire_all()
    m = db.get(Monitor, mid)
    assert m.lease_until is None and m.next_check_at > utcnow()
    assert db.scalar(select(func.count(MonitorCheck.id))) == 1


def test_down_and_recovered_notifications_queued_once(client, server, db):
    ch = client.post(
        "/api/notifications",
        json={"name": "hook", "type": "webhook", "config": {"url": server.url("/hook")}},
    ).json()
    mid = make_monitor(client, server.url("/ok"), retries=0)["id"]
    for _ in range(3):
        apply(db, mid, fail())
    apply(db, mid, ok())
    events = db.scalars(select(NotificationEvent).order_by(NotificationEvent.id)).all()
    assert [e.event_type for e in events] == ["monitor_down", "monitor_recovered"]
    assert all(e.channel_id == ch["id"] for e in events)

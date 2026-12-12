"""Monitor CRUD, validation, pause/resume, manual checks, history and secret masking."""

from app.models import Monitor
from tests.conftest import make_monitor


def test_create_and_get(client, server):
    m = make_monitor(client, server.url("/ok"), tags=["Prod", "api"], expected_status_codes="200, 204")
    assert m["status"] == "pending"
    assert m["method"] == "GET"
    assert m["tags"] == ["prod", "api"]
    assert m["expected_status_codes"] == "200,204"
    assert m["next_check_at"] is not None
    r = client.get(f"/api/monitors/{m['id']}")
    assert r.status_code == 200 and r.json()["name"] == "Test API"


def test_defaults(client, server):
    r = client.post("/api/monitors", json={"name": "d", "url": server.url("/ok")})
    assert r.status_code == 201
    body = r.json()
    assert body["timeout_seconds"] == 10
    assert body["expected_status_codes"] == "200"
    assert body["interval_seconds"] == 300


def test_validation_errors(client, server):
    cases = [
        {"name": "", "url": server.url("/")},
        {"name": "x", "url": "not a url"},
        {"name": "x", "url": server.url("/"), "interval_seconds": 42},
        {"name": "x", "url": server.url("/"), "timeout_seconds": 0},
        {"name": "x", "url": server.url("/"), "timeout_seconds": 999},
        {"name": "x", "url": server.url("/"), "method": "TRACE"},
        {"name": "x", "url": server.url("/"), "expected_status_codes": "abc"},
        {"name": "x", "url": server.url("/"), "expected_status_codes": "700"},
        {"name": "x", "url": server.url("/"), "headers": [{"name": "Host", "value": "evil"}]},
        {"name": "x", "url": server.url("/"), "headers": [{"name": "X-A", "value": "a\r\nInjected: 1"}]},
        {"name": "x", "url": server.url("/"), "auth_type": "bearer"},
        {"name": "x", "url": server.url("/"), "notification_channel_ids": [999]},
    ]
    for payload in cases:
        r = client.post("/api/monitors", json=payload)
        assert r.status_code == 422, (payload, r.text)
        assert "error" in r.json()


def test_update(client, server):
    m = make_monitor(client, server.url("/ok"))
    payload = {**m, "name": "Renamed", "interval_seconds": 300, "method": "POST", "body": "{}"}
    r = client.put(f"/api/monitors/{m['id']}", json=payload)
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Renamed"
    assert r.json()["method"] == "POST"
    assert r.json()["body"] == "{}"


def test_update_missing_returns_404(client, server):
    r = client.put("/api/monitors/9999", json={"name": "x", "url": server.url("/")})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_delete(client, server):
    m = make_monitor(client, server.url("/ok"))
    client.post(f"/api/monitors/{m['id']}/check")
    assert client.delete(f"/api/monitors/{m['id']}").status_code == 204
    assert client.get(f"/api/monitors/{m['id']}").status_code == 404


def test_pause_resume(client, server, db):
    m = make_monitor(client, server.url("/ok"))
    r = client.post(f"/api/monitors/{m['id']}/pause")
    assert r.json()["status"] == "paused" and r.json()["enabled"] is False
    assert r.json()["next_check_at"] is None
    r = client.post(f"/api/monitors/{m['id']}/resume")
    assert r.json()["status"] == "pending" and r.json()["enabled"] is True
    assert r.json()["next_check_at"] is not None


def test_manual_check_records_result_without_changing_schedule(client, server, db):
    m = make_monitor(client, server.url("/ok"))
    before = db.get(Monitor, m["id"]).next_check_at
    r = client.post(f"/api/monitors/{m['id']}/check")
    assert r.status_code == 200
    check = r.json()
    assert check["success"] is True and check["is_manual"] is True and check["status_code"] == 200
    db.expire_all()
    mon = db.get(Monitor, m["id"])
    assert mon.next_check_at == before
    assert mon.status == "up"
    assert mon.last_status_code == 200


def test_manual_check_on_paused_monitor_keeps_paused(client, server):
    m = make_monitor(client, server.url("/ok"))
    client.post(f"/api/monitors/{m['id']}/pause")
    client.post(f"/api/monitors/{m['id']}/check")
    assert client.get(f"/api/monitors/{m['id']}").json()["status"] == "paused"


def test_check_history_pagination_and_uptime(client, server):
    m = make_monitor(client, server.url("/ok"), retries=0)
    for _ in range(3):
        client.post(f"/api/monitors/{m['id']}/check")
    server.set("/ok", status=503)
    client.post(f"/api/monitors/{m['id']}/check")
    r = client.get(f"/api/monitors/{m['id']}/checks", params={"page_size": 2})
    body = r.json()
    assert body["total"] == 4 and len(body["items"]) == 2
    assert body["items"][0]["success"] is False  # newest first
    failed = client.get(f"/api/monitors/{m['id']}/checks", params={"success": False}).json()
    assert failed["total"] == 1
    uptime = {u["period"]: u for u in client.get(f"/api/monitors/{m['id']}/uptime").json()}
    assert uptime["24h"]["uptime_percentage"] == 75.0
    assert uptime["24h"]["total_checks"] == 4 and uptime["24h"]["failed_checks"] == 1
    series = client.get(f"/api/monitors/{m['id']}/response-times", params={"period": "24h"}).json()
    assert sum(p["checks"] for p in series) == 4
    assert client.get(f"/api/monitors/{m['id']}").json()["uptime_24h"] == 75.0


def test_list_search_filter_sort(client, server):
    make_monitor(client, server.url("/ok"), name="Billing API", tags=["payments"])
    b = make_monitor(client, server.url("/ok"), name="Auth service")
    make_monitor(client, server.url("/ok"), name="Catalog")
    client.post(f"/api/monitors/{b['id']}/pause")
    assert client.get("/api/monitors", params={"q": "billing"}).json()["total"] == 1
    assert client.get("/api/monitors", params={"q": "payments"}).json()["total"] == 1
    assert client.get("/api/monitors", params={"tag": "payments"}).json()["total"] == 1
    paused = client.get("/api/monitors", params={"status": "paused"}).json()
    assert [m["name"] for m in paused["items"]] == ["Auth service"]
    names = [m["name"] for m in client.get("/api/monitors", params={"sort": "name", "order": "desc"}).json()["items"]]
    assert names == ["Catalog", "Billing API", "Auth service"]
    assert client.get("/api/monitors/tags").json() == ["payments"]


def test_sensitive_headers_and_auth_secrets_masked(client, server):
    m = make_monitor(
        client,
        server.url("/ok"),
        headers=[{"name": "X-Api-Key", "value": "super-secret"}, {"name": "Accept", "value": "application/json"}],
        auth_type="bearer",
        auth_secret="bearer-secret",
    )
    text = client.get(f"/api/monitors/{m['id']}").text
    assert "super-secret" not in text and "bearer-secret" not in text
    headers = {h["name"]: h["value"] for h in m["headers"]}
    assert headers == {"X-Api-Key": "********", "Accept": "application/json"}
    assert m["has_auth_secret"] is True

    # Saving the masked value back keeps the stored secret.
    r = client.put(f"/api/monitors/{m['id']}", json={**m, "auth_secret": None})
    assert r.status_code == 200
    client.post(f"/api/monitors/{m['id']}/check")
    sent = server.requests[-1]["headers"]
    assert sent["X-Api-Key"] == "super-secret"
    assert sent["Authorization"] == "Bearer bearer-secret"


def test_secrets_encrypted_in_database(client, server, db):
    m = make_monitor(client, server.url("/ok"), headers=[{"name": "Authorization", "value": "Token abc123"}])
    row = db.get(Monitor, m["id"])
    assert "abc123" not in (row.headers_encrypted or "")


def test_baseline_reset(client, server):
    m = make_monitor(client, server.url("/ok"), change_detection_enabled=True)
    client.post(f"/api/monitors/{m['id']}/check")
    assert client.get(f"/api/monitors/{m['id']}").json()["baseline_created_at"] is not None
    r = client.post(f"/api/monitors/{m['id']}/baseline/reset")
    assert r.json()["baseline_created_at"] is None


def test_consistent_error_format_for_unknown_route(client):
    r = client.get("/api/monitors/abc")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"

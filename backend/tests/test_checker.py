"""HTTP check execution against a local test server."""

import asyncio
import socket

from app.monitoring.checker import MonitorSpec, run_check
from app.security.ssrf import DNSResolutionError


def check(**kw):
    return asyncio.run(run_check(MonitorSpec(id=1, **kw)))


def test_success_and_status_code(server):
    o = check(url=server.url("/ok"))
    assert o.success
    assert o.status_code == 200
    assert o.error_category is None
    assert o.response_size == len(b'{"status": "ok"}')
    assert o.response_headers["content-type"] == "application/json"


def test_http_error_status_is_failure(server):
    server.set("/fail", status=500, body=b"boom")
    o = check(url=server.url("/fail"))
    assert not o.success
    assert o.status_code == 500
    assert o.error_category == "http_status"


def test_expected_status_ranges(server):
    server.set("/created", status=201)
    server.set("/missing", status=404)
    assert not check(url=server.url("/created")).success
    assert check(url=server.url("/created"), expected_status_codes="200-204").success
    assert check(url=server.url("/created"), expected_status_codes="2xx").success
    assert check(url=server.url("/missing"), expected_status_codes="200,404").success


def test_response_time_measured(server):
    server.set("/slow", delay=0.3)
    o = check(url=server.url("/slow"))
    assert o.success
    assert 280 <= o.response_time_ms < 3000


def test_timeout(server):
    server.set("/hang", delay=3)
    o = check(url=server.url("/hang"), timeout_seconds=1)
    assert not o.success
    assert o.error_category == "timeout"
    assert o.status_code is None


def test_dns_failure():
    async def resolver(host, port):
        raise DNSResolutionError(f"DNS lookup failed for {host}")

    o = asyncio.run(run_check(MonitorSpec(id=1, url="http://does-not-exist.invalid/"), resolver=resolver))
    assert not o.success
    assert o.error_category == "dns"


def test_real_dns_failure_for_invalid_tld():
    o = check(url="http://apiwatch-test.invalid/")
    assert not o.success
    assert o.error_category == "dns"


def test_connection_refused():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    o = check(url=f"http://127.0.0.1:{port}/")
    assert not o.success
    assert o.error_category == "connection_refused"


def test_keyword_assertions(server):
    server.set("/kw", body=b"service healthy", content_type="text/plain")
    assert check(url=server.url("/kw"), keyword="healthy").success
    o = check(url=server.url("/kw"), keyword="database ok")
    assert not o.success
    assert o.error_category == "assertion"
    assert o.assertion_passed is False
    o = check(url=server.url("/kw"), keyword="error", keyword_mode="not_contains")
    assert o.success and o.assertion_passed is True


def test_headers_body_and_auth_are_sent(server):
    server.set("/echo", status=201)
    o = check(
        url=server.url("/echo"),
        method="POST",
        expected_status_codes="201",
        headers={"X-Custom": "1"},
        body='{"a": 1}',
        body_content_type="application/json",
        auth_type="bearer",
        auth_secret="tok123",
    )
    assert o.success
    req = server.requests[-1]
    assert req["method"] == "POST"
    assert req["headers"]["X-Custom"] == "1"
    assert req["headers"]["Authorization"] == "Bearer tok123"
    assert req["headers"]["Content-Type"] == "application/json"
    assert req["body"] == b'{"a": 1}'


def test_basic_auth(server):
    check(url=server.url("/ok"), auth_type="basic", auth_username="u", auth_secret="p")
    assert server.requests[-1]["headers"]["Authorization"] == "Basic dTpw"


def test_redirects_followed_or_not(server):
    server.set("/old", status=301, body=b"", headers={"Location": "/ok"})
    o = check(url=server.url("/old"))
    assert o.success and o.status_code == 200
    o = check(url=server.url("/old"), follow_redirects=False)
    assert not o.success and o.status_code == 301


def test_redirect_loop(server):
    server.set("/loop", status=302, body=b"", headers={"Location": "/loop"})
    o = check(url=server.url("/loop"))
    assert not o.success
    assert o.error_category == "too_many_redirects"


def test_head_and_options(server):
    assert check(url=server.url("/ok"), method="HEAD").success
    assert check(url=server.url("/ok"), method="OPTIONS").success


def test_large_body_truncated_but_size_reported(server, monkeypatch):
    from app.config import get_settings

    get_settings().max_response_body_bytes = 1024
    server.set("/big", body=b"x" * 50_000, content_type="text/plain")
    o = check(url=server.url("/big"), keyword="y")
    assert o.response_size == 50_000
    assert "truncated" in o.assertion_message


def test_change_detection_fingerprint(server):
    server.set("/data", json={"value": 1, "ts": "2025-01-01T00:00:00Z"})
    a = check(url=server.url("/data"), change_detection_enabled=True, change_ignore_fields=["ts"])
    server.set("/data", json={"ts": "2026-02-02T00:00:00Z", "value": 1})
    b = check(url=server.url("/data"), change_detection_enabled=True, change_ignore_fields=["ts"])
    server.set("/data", json={"ts": "2026-02-02T00:00:00Z", "value": 2})
    c = check(url=server.url("/data"), change_detection_enabled=True, change_ignore_fields=["ts"])
    assert a.fingerprint == b.fingerprint
    assert c.fingerprint != a.fingerprint


def test_ssl_error_category(server):
    # Speaking TLS to a plain HTTP server produces a TLS failure, not a crash.
    o = check(url=f"https://127.0.0.1:{server.port}/ok")
    assert not o.success
    assert o.error_category in ("ssl", "connection_error", "invalid_response")

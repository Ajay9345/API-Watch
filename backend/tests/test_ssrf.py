"""SSRF protection: address classification, DNS validation, redirects and API validation."""

import asyncio
import ipaddress

import pytest

from app.config import Settings
from app.monitoring.checker import MonitorSpec, run_check
from app.monitoring.http import safe_request
from app.security.ssrf import (
    BlockedDestinationError,
    DNSResolutionError,
    ip_block_reason,
    parse_target,
    resolve_and_validate,
    validate_url_static,
)

STRICT = Settings(allowed_private_cidrs="", allow_private_networks=False)


@pytest.mark.parametrize(
    "addr",
    [
        "127.0.0.1",
        "127.1.2.3",
        "10.0.0.5",
        "172.16.3.4",
        "192.168.1.1",
        "169.254.169.254",
        "169.254.1.1",
        "100.64.0.1",  # carrier-grade NAT
        "0.0.0.0",
        "::1",
        "fe80::1",
        "fc00::1",
        "fd00:ec2::254",
        "::ffff:127.0.0.1",  # IPv4-mapped loopback
        "::ffff:10.0.0.1",
        "64:ff9b::a00:1",  # NAT64 of 10.0.0.1
        "2002:7f00:1::",  # 6to4 of 127.0.0.1
        "224.0.0.1",
        "255.255.255.255",
    ],
)
def test_internal_addresses_blocked(addr):
    assert ip_block_reason(ipaddress.ip_address(addr), STRICT) is not None


@pytest.mark.parametrize("addr", ["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111", "8.8.8.8"])
def test_public_addresses_allowed(addr):
    assert ip_block_reason(ipaddress.ip_address(addr), STRICT) is None


def test_metadata_blocked_even_when_private_allowed():
    permissive = Settings(allow_private_networks=True)
    assert ip_block_reason(ipaddress.ip_address("10.1.1.1"), permissive) is None
    assert ip_block_reason(ipaddress.ip_address("169.254.169.254"), permissive) is not None
    assert ip_block_reason(ipaddress.ip_address("::ffff:169.254.169.254"), permissive) is not None


def test_cidr_allowlist_is_narrow():
    s = Settings(allowed_private_cidrs="10.20.0.0/16")
    assert ip_block_reason(ipaddress.ip_address("10.20.5.5"), s) is None
    assert ip_block_reason(ipaddress.ip_address("10.21.5.5"), s) is not None
    assert ip_block_reason(ipaddress.ip_address("127.0.0.1"), s) is not None


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "gopher://example.com/",
        "ftp://example.com/",
        "javascript:alert(1)",
        "http://user:pass@example.com/",
        "http:///nohost",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://example.com:99999/",
    ],
)
def test_dangerous_urls_rejected(url):
    with pytest.raises(BlockedDestinationError):
        parse_target(url)


@pytest.mark.parametrize(
    "url",
    ["http://localhost/", "http://api.localhost:8000/", "http://127.0.0.1:5432/", "http://[::1]/", "http://10.0.0.1/"],
)
def test_static_validation_rejects_internal(url):
    with pytest.raises(BlockedDestinationError):
        validate_url_static(url, STRICT)


def test_dns_rebinding_any_private_answer_blocks(monkeypatch):
    async def resolver(host, port):
        return ["93.184.216.34", "10.0.0.7"]  # mixed answer

    monkeypatch.setattr("app.security.ssrf.get_settings", lambda: STRICT)
    with pytest.raises(BlockedDestinationError):
        asyncio.run(resolve_and_validate(parse_target("http://evil.example/"), resolver=resolver))


def test_hostname_resolving_to_internal_blocked(monkeypatch):
    async def resolver(host, port):
        return ["127.0.0.1"]

    monkeypatch.setattr("app.security.ssrf.get_settings", lambda: STRICT)
    spec = MonitorSpec(id=1, url="http://looks-public.example/")
    outcome = asyncio.run(run_check(spec, resolver=resolver))
    assert not outcome.success
    assert outcome.error_category == "blocked"


def test_validated_ip_is_the_one_contacted(server):
    """The request is pinned to the resolved IP; the Host header keeps the original name."""
    server.set("/pinned", json={"ok": True})
    calls = []

    async def resolver(host, port):
        calls.append(host)
        return ["127.0.0.1"]

    url = f"http://my-service.example:{server.port}/pinned"
    resp = asyncio.run(safe_request("GET", url, resolver=resolver))
    assert resp.status_code == 200
    assert calls == ["my-service.example"]
    assert server.requests[-1]["headers"]["Host"] == f"my-service.example:{server.port}"


def test_redirect_to_internal_address_blocked(server, monkeypatch):
    server.set("/redir", status=302, body=b"", headers={"Location": "http://169.254.169.254/latest/meta-data/"})
    with pytest.raises(BlockedDestinationError):
        asyncio.run(safe_request("GET", server.url("/redir")))


def test_redirect_to_disallowed_private_range_blocked(server):
    server.set("/redir", status=301, body=b"", headers={"Location": "http://10.0.0.1/admin"})
    with pytest.raises(BlockedDestinationError):
        asyncio.run(safe_request("GET", server.url("/redir")))


def test_redirect_scheme_downgrade_to_file_blocked(server):
    server.set("/redir", status=302, body=b"", headers={"Location": "file:///etc/passwd"})
    with pytest.raises(BlockedDestinationError):
        asyncio.run(safe_request("GET", server.url("/redir")))


def test_dns_failure_raises(monkeypatch):
    async def resolver(host, port):
        raise DNSResolutionError("DNS lookup failed for nowhere.invalid")

    with pytest.raises(DNSResolutionError):
        asyncio.run(resolve_and_validate(parse_target("http://nowhere.invalid/"), resolver=resolver))


def test_api_rejects_internal_monitor_urls(client, monkeypatch):
    from app.config import get_settings

    get_settings().allowed_private_cidrs = ""
    for url in ["http://localhost:8000/api", "http://127.0.0.1/", "http://169.254.169.254/", "http://[::1]:5432/"]:
        r = client.post("/api/monitors", json={"name": "x", "url": url, "interval_seconds": 60})
        assert r.status_code == 422, url
        assert r.json()["error"]["code"] == "validation_error"


def test_api_rejects_non_http_schemes(client):
    r = client.post("/api/monitors", json={"name": "x", "url": "file:///etc/passwd", "interval_seconds": 60})
    assert r.status_code == 422

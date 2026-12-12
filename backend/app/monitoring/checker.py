"""Execution of a single HTTP check. Pure async logic, no database access."""

from __future__ import annotations

import asyncio
import base64
import logging
import ssl
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import httpx

from app.db import utcnow
from app.monitoring.assertions import check_keyword, fingerprint_response, status_matches
from app.monitoring.http import TooManyRedirectsError, safe_request
from app.monitoring.ssl_check import CertificateInfo, inspect_certificate
from app.security.redact import sanitize_message
from app.security.ssrf import (
    BlockedDestinationError,
    DNSResolutionError,
    Resolver,
    parse_target,
    resolve_and_validate,
)

log = logging.getLogger(__name__)


@dataclass
class MonitorSpec:
    """A decrypted, detached snapshot of a monitor's configuration."""

    id: int
    url: str
    method: str = "GET"
    timeout_seconds: float = 10
    expected_status_codes: str = "200"
    headers: dict[str, str] = field(default_factory=dict)
    body: str | None = None
    body_content_type: str | None = None
    auth_type: str = "none"
    auth_username: str | None = None
    auth_secret: str | None = None
    keyword: str | None = None
    keyword_mode: str = "contains"
    follow_redirects: bool = True
    verify_tls: bool = True
    change_detection_enabled: bool = False
    change_json_paths: list[str] = field(default_factory=list)
    change_ignore_fields: list[str] = field(default_factory=list)
    ssl_due: bool = False


@dataclass
class CheckOutcome:
    checked_at: datetime
    success: bool
    status_code: int | None = None
    response_time_ms: int | None = None
    error_category: str | None = None
    error_message: str | None = None
    response_size: int | None = None
    response_headers: dict[str, str] | None = None
    assertion_passed: bool | None = None
    assertion_message: str | None = None
    fingerprint: str | None = None
    selected_values: dict[str, Any] | None = None
    certificate: CertificateInfo | None = None


def build_headers(spec: MonitorSpec) -> dict[str, str]:
    headers = dict(spec.headers)
    if spec.body is not None and spec.body_content_type and not any(k.lower() == "content-type" for k in headers):
        headers["Content-Type"] = spec.body_content_type
    if spec.auth_type == "basic" and spec.auth_username is not None:
        raw = f"{spec.auth_username}:{spec.auth_secret or ''}".encode()
        headers["Authorization"] = "Basic " + base64.b64encode(raw).decode()
    elif spec.auth_type == "bearer" and spec.auth_secret:
        headers["Authorization"] = f"Bearer {spec.auth_secret}"
    return headers


def _chain(exc: BaseException) -> list[BaseException]:
    out: list[BaseException] = []
    cur: BaseException | None = exc
    while cur is not None and cur not in out:
        out.append(cur)
        cur = cur.__cause__ or cur.__context__
    return out


def classify_exception(exc: BaseException) -> tuple[str, str]:
    """Map an exception to ``(error_category, sanitized message)``."""
    chain = _chain(exc)
    if isinstance(exc, BlockedDestinationError):
        return "blocked", sanitize_message(str(exc))
    if isinstance(exc, DNSResolutionError):
        return "dns", sanitize_message(str(exc))
    if isinstance(exc, TooManyRedirectsError):
        return "too_many_redirects", sanitize_message(str(exc))
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError, httpx.TimeoutException)):
        return "timeout", "Request timed out"
    if any(isinstance(e, ssl.SSLError) for e in chain) or "SSL" in str(exc) or "CERTIFICATE" in str(exc):
        return "ssl", sanitize_message(f"TLS error: {exc}")
    if any(isinstance(e, ConnectionRefusedError) for e in chain) or "refused" in str(exc).lower():
        return "connection_refused", "Connection refused"
    if isinstance(exc, (httpx.RemoteProtocolError, httpx.DecodingError, httpx.LocalProtocolError)):
        return "invalid_response", sanitize_message(f"Invalid HTTP response: {exc}")
    if isinstance(exc, (httpx.ConnectError, httpx.NetworkError, OSError)):
        return "connection_error", sanitize_message(f"Connection failed: {exc}" if str(exc) else "Connection failed")
    return "unexpected", sanitize_message(f"Unexpected error: {type(exc).__name__}")


async def run_check(
    spec: MonitorSpec,
    *,
    resolver: Resolver | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> CheckOutcome:
    """Run one check. Never raises: every failure becomes a failed outcome."""
    checked_at = utcnow()
    try:
        content = spec.body.encode() if spec.body is not None and spec.method not in ("GET", "HEAD") else None
        resp = await safe_request(
            spec.method,
            spec.url,
            headers=build_headers(spec),
            content=content,
            timeout=float(spec.timeout_seconds),
            follow_redirects=spec.follow_redirects,
            verify_tls=spec.verify_tls,
            resolver=resolver,
            transport=transport,
        )
    except Exception as exc:  # noqa: BLE001 - classified below, never propagated
        category, message = classify_exception(exc)
        if category == "unexpected":
            log.warning("Unexpected error checking monitor %s: %s", spec.id, type(exc).__name__)
        outcome = CheckOutcome(checked_at=checked_at, success=False, error_category=category, error_message=message)
        if spec.ssl_due and category == "ssl":
            outcome.certificate = await _certificate(spec, resolver)
        return outcome

    outcome = CheckOutcome(
        checked_at=checked_at,
        success=True,
        status_code=resp.status_code,
        response_time_ms=resp.elapsed_ms,
        response_size=resp.size,
        response_headers=resp.captured_headers(),
    )

    if not status_matches(resp.status_code, spec.expected_status_codes):
        outcome.success = False
        outcome.error_category = "http_status"
        outcome.error_message = f"Unexpected HTTP status {resp.status_code} (expected {spec.expected_status_codes})"

    if outcome.success and spec.keyword:
        passed, msg = check_keyword(resp.body, spec.keyword, spec.keyword_mode, resp.truncated)
        outcome.assertion_passed = passed
        outcome.assertion_message = sanitize_message(msg)
        if not passed:
            outcome.success = False
            outcome.error_category = "assertion"
            outcome.error_message = outcome.assertion_message

    if outcome.success and spec.change_detection_enabled and spec.method != "HEAD":
        outcome.fingerprint, outcome.selected_values = fingerprint_response(
            resp.body, resp.headers.get("content-type"), spec.change_json_paths, spec.change_ignore_fields
        )

    if spec.ssl_due and spec.url.lower().startswith("https://"):
        outcome.certificate = await _certificate(spec, resolver)
    return outcome


async def _certificate(spec: MonitorSpec, resolver: Resolver | None) -> CertificateInfo | None:
    try:
        target = parse_target(spec.url)
        if target.scheme != "https":
            return None
        ip = await resolve_and_validate(target, resolver=resolver)
        return await asyncio.to_thread(
            inspect_certificate, target.hostname, ip, target.port, float(spec.timeout_seconds)
        )
    except (BlockedDestinationError, DNSResolutionError, OSError) as e:
        return CertificateInfo(False, None, None, None, sanitize_message(str(e)))

"""SSRF-safe outbound HTTP client.

Each hop is resolved and validated, then the request is sent to the validated
IP address directly. The original hostname is preserved in the ``Host`` header
and used for TLS SNI and certificate verification, so HTTPS stays fully
verified while DNS rebinding cannot change the destination after validation.

A fresh client is used per hop so connections negotiated for one hostname are
never reused for another.
"""

from __future__ import annotations

import asyncio
import ssl
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from functools import lru_cache
from urllib.parse import urljoin

import certifi
import httpx

from app.config import get_settings
from app.security.ssrf import Resolver, parse_target, resolve_and_validate

REDIRECT_CODES = {301, 302, 303, 307, 308}
CAPTURED_HEADERS = ("content-type", "content-length", "server", "cache-control", "location", "date", "etag")


class TooManyRedirectsError(Exception):
    pass


@dataclass
class OutboundResponse:
    status_code: int
    headers: httpx.Headers
    body: bytes
    size: int
    elapsed_ms: int
    final_url: str
    truncated: bool
    redirects: list[str] = field(default_factory=list)

    def captured_headers(self) -> dict[str, str]:
        return {k: self.headers[k][:200] for k in CAPTURED_HEADERS if k in self.headers}


@lru_cache
def verified_ssl_context() -> ssl.SSLContext:
    return ssl.create_default_context(cafile=certifi.where())


@lru_cache
def unverified_ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


def _host_header(url: httpx.URL) -> str:
    host = url.host
    if ":" in host:  # IPv6 literal
        host = f"[{host}]"
    default = 443 if url.scheme == "https" else 80
    return host if url.port in (None, default) else f"{host}:{url.port}"


async def safe_request(
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    content: bytes | None = None,
    timeout: float = 10.0,
    follow_redirects: bool = True,
    verify_tls: bool = True,
    max_body_bytes: int | None = None,
    resolver: Resolver | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> OutboundResponse:
    """Send a request with SSRF validation on every hop.

    The whole operation (all hops, including reading the body) is bounded by
    ``timeout`` seconds.
    """
    settings = get_settings()
    max_body = max_body_bytes if max_body_bytes is not None else settings.max_response_body_bytes
    async with asyncio.timeout(timeout):
        return await _request_hops(
            method.upper(),
            url,
            dict(headers or {}),
            content,
            timeout,
            follow_redirects,
            verify_tls,
            max_body,
            settings.max_redirects,
            resolver,
            transport,
        )


async def _request_hops(
    method: str,
    url: str,
    headers: dict[str, str],
    content: bytes | None,
    timeout: float,
    follow_redirects: bool,
    verify_tls: bool,
    max_body: int,
    max_redirects: int,
    resolver: Resolver | None,
    transport: httpx.AsyncBaseTransport | None,
) -> OutboundResponse:
    settings = get_settings()
    redirects: list[str] = []
    current = url
    start = time.perf_counter()
    while True:
        target = parse_target(current)
        ip = await resolve_and_validate(target, resolver=resolver)
        original = httpx.URL(current)
        pinned = original.copy_with(host=ip)
        hop_headers = {"User-Agent": settings.user_agent, **headers, "Host": _host_header(original)}
        extensions: dict[str, object] = {}
        if original.scheme == "https":
            extensions["sni_hostname"] = target.hostname
        verify: ssl.SSLContext = verified_ssl_context() if verify_tls else unverified_ssl_context()
        async with httpx.AsyncClient(
            verify=verify,
            transport=transport,
            timeout=httpx.Timeout(timeout),
            follow_redirects=False,
            trust_env=False,
        ) as client:
            request = client.build_request(method, pinned, headers=hop_headers, content=content, extensions=extensions)
            response = await client.send(request, stream=True)
            try:
                body = bytearray()
                size = 0
                truncated = False
                if method != "HEAD":
                    chunks = _single(response.content) if response.is_stream_consumed else response.aiter_raw()
                    async for chunk in chunks:
                        size += len(chunk)
                        if len(body) < max_body:
                            body.extend(chunk[: max_body - len(body)])
                        if size >= max_body:
                            truncated = True
                            break
                if truncated or method == "HEAD":
                    declared = response.headers.get("content-length")
                    if declared and declared.isdigit():
                        size = max(size, int(declared))
            finally:
                await response.aclose()

        location = response.headers.get("location")
        if follow_redirects and response.status_code in REDIRECT_CODES and location:
            if len(redirects) >= max_redirects:
                raise TooManyRedirectsError(f"Exceeded {max_redirects} redirects")
            next_url = urljoin(current, location)
            redirects.append(next_url)
            if response.status_code == 303 or (response.status_code in (301, 302) and method == "POST"):
                method, content = "GET", None
                headers = {k: v for k, v in headers.items() if k.lower() not in ("content-type", "content-length")}
            if httpx.URL(next_url).host != original.host:
                # Never forward credentials to a different host.
                headers = {k: v for k, v in headers.items() if k.lower() not in ("authorization", "cookie")}
            current = next_url
            continue

        # Decode content-encoding for assertions (body stays bounded by max_body).
        decoded = _decode_body(bytes(body), response.headers.get("content-encoding"), max_body)
        return OutboundResponse(
            status_code=response.status_code,
            headers=response.headers,
            body=decoded,
            size=size,
            elapsed_ms=int((time.perf_counter() - start) * 1000),
            final_url=current,
            truncated=truncated,
            redirects=redirects,
        )


async def _single(data: bytes) -> AsyncIterator[bytes]:
    yield data


def _decode_body(raw: bytes, encoding: str | None, max_body: int) -> bytes:
    if not encoding or encoding.lower() == "identity":
        return raw
    import zlib

    try:
        enc = encoding.lower()
        if enc == "gzip":
            d = zlib.decompressobj(16 + zlib.MAX_WBITS)
        elif enc == "deflate":
            d = zlib.decompressobj()
        else:
            return raw
        return d.decompress(raw, max_body)
    except zlib.error:
        return raw

"""Server-Side Request Forgery (SSRF) protection.

APIWatch makes HTTP requests to user-supplied URLs, so every outbound
request goes through these checks:

* only ``http``/``https`` URLs, without embedded credentials;
* hostnames are resolved by us, and *every* resolved address must be public;
* the connection is then made to the exact IP address we validated (see
  ``app.monitoring.http``), so a second DNS answer (DNS rebinding) cannot
  redirect it to an internal host;
* every redirect hop is validated again in the same way.

Private ranges can be explicitly allowed for trusted internal monitoring via
``ALLOW_PRIVATE_NETWORKS`` or ``ALLOWED_PRIVATE_CIDRS``. Cloud metadata
endpoints, unspecified and multicast addresses are always blocked.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

from app.config import Settings, get_settings

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address
Resolver = Callable[[str, int], Awaitable[list[str]]]

ALLOWED_SCHEMES = ("http", "https")

# Always blocked, even when private networks are allowed.
ALWAYS_BLOCKED_NETWORKS = [
    ipaddress.ip_network("169.254.169.254/32"),  # AWS/GCP/Azure/OpenStack metadata
    ipaddress.ip_network("169.254.170.2/32"),  # AWS ECS task metadata
    ipaddress.ip_network("100.100.100.200/32"),  # Alibaba Cloud metadata
    ipaddress.ip_network("fd00:ec2::254/128"),  # AWS IMDS over IPv6
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("::/128"),
    ipaddress.ip_network("224.0.0.0/4"),  # multicast
    ipaddress.ip_network("ff00::/8"),
    ipaddress.ip_network("255.255.255.255/32"),
]

BLOCKED_HOSTNAMES = {
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
    "instance-data.ec2.internal",
}


class BlockedDestinationError(ValueError):
    """The URL or the address it resolves to is not allowed."""


class DNSResolutionError(Exception):
    """The hostname could not be resolved."""


@dataclass(frozen=True)
class ParsedTarget:
    scheme: str
    hostname: str
    port: int


def _embedded_ipv4(ip: ipaddress.IPv6Address) -> ipaddress.IPv4Address | None:
    if ip.ipv4_mapped is not None:
        return ip.ipv4_mapped
    if ip.sixtofour is not None:
        return ip.sixtofour
    if ip.teredo is not None:
        return ip.teredo[1]
    # NAT64 well-known prefix 64:ff9b::/96
    if ip in ipaddress.ip_network("64:ff9b::/96"):
        return ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
    return None


def ip_block_reason(ip: IPAddress, settings: Settings | None = None) -> str | None:
    """Return why ``ip`` is blocked, or ``None`` when it may be contacted."""
    settings = settings or get_settings()
    if isinstance(ip, ipaddress.IPv6Address):
        embedded = _embedded_ipv4(ip)
        if embedded is not None:
            return ip_block_reason(embedded, settings)
    for net in ALWAYS_BLOCKED_NETWORKS:
        if ip.version == net.version and ip in net:
            return f"address {ip} is a reserved or metadata address"
    if ip.is_global and not ip.is_multicast:
        return None
    if settings.allow_private_networks:
        return None
    for net in settings.private_network_allowlist:
        if ip.version == net.version and ip in net:
            return None
    kind = (
        "loopback"
        if ip.is_loopback
        else "link-local"
        if ip.is_link_local
        else "private"
        if ip.is_private
        else "non-public"
    )
    return f"address {ip} is {kind}; private network targets are disabled"


def parse_target(url: str) -> ParsedTarget:
    """Validate the syntax of an outbound URL (no network access)."""
    if len(url) > 2048:
        raise BlockedDestinationError("URL is too long")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as e:
        raise BlockedDestinationError("URL is malformed") from e
    scheme = parts.scheme.lower()
    if scheme not in ALLOWED_SCHEMES:
        raise BlockedDestinationError("Only http:// and https:// URLs are allowed")
    if parts.username is not None or parts.password is not None:
        raise BlockedDestinationError("Credentials in URLs are not allowed; use the authentication settings")
    hostname = (parts.hostname or "").rstrip(".").lower()
    if not hostname:
        raise BlockedDestinationError("URL must include a hostname")
    if hostname in BLOCKED_HOSTNAMES:
        raise BlockedDestinationError("Cloud metadata endpoints are not allowed")
    port = port or (443 if scheme == "https" else 80)
    if not 0 < port < 65536:
        raise BlockedDestinationError("Invalid port")
    return ParsedTarget(scheme=scheme, hostname=hostname, port=port)


def literal_ip(hostname: str) -> IPAddress | None:
    try:
        return ipaddress.ip_address(hostname.strip("[]"))
    except ValueError:
        return None


def validate_url_static(url: str, settings: Settings | None = None) -> ParsedTarget:
    """Validation used when saving a monitor: syntax, blocked names and IP literals."""
    target = parse_target(url)
    settings = settings or get_settings()
    if target.hostname == "localhost" or target.hostname.endswith(".localhost"):
        if not (settings.allow_private_networks or _loopback_allowlisted(settings)):
            raise BlockedDestinationError("localhost targets are not allowed")
    ip = literal_ip(target.hostname)
    if ip is not None:
        reason = ip_block_reason(ip, settings)
        if reason:
            raise BlockedDestinationError(f"Destination blocked: {reason}")
    return target


def _loopback_allowlisted(settings: Settings) -> bool:
    return any(ipaddress.ip_address("127.0.0.1") in n for n in settings.private_network_allowlist if n.version == 4)


async def system_resolver(host: str, port: int) -> list[str]:
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as e:
        raise DNSResolutionError(f"DNS lookup failed for {host}") from e
    addrs: list[str] = []
    for info in infos:
        addr = str(info[4][0])
        if addr not in addrs:
            addrs.append(addr)
    if not addrs:
        raise DNSResolutionError(f"DNS lookup returned no addresses for {host}")
    return addrs


async def resolve_and_validate(
    target: ParsedTarget, resolver: Resolver | None = None, settings: Settings | None = None
) -> str:
    """Resolve the hostname and return one validated IP to connect to.

    All returned addresses must pass validation; a hostname that resolves to a
    mix of public and private addresses is rejected.
    """
    settings = settings or get_settings()
    if target.hostname == "localhost" or target.hostname.endswith(".localhost"):
        if not (settings.allow_private_networks or _loopback_allowlisted(settings)):
            raise BlockedDestinationError("localhost targets are not allowed")
    ip = literal_ip(target.hostname)
    if ip is not None:
        candidates = [str(ip)]
    else:
        candidates = await (resolver or system_resolver)(target.hostname, target.port)
    chosen: str | None = None
    for raw in candidates:
        try:
            addr = ipaddress.ip_address(raw.split("%", 1)[0])
        except ValueError as e:
            raise BlockedDestinationError("Resolver returned an invalid address") from e
        reason = ip_block_reason(addr, settings)
        if reason:
            raise BlockedDestinationError(f"Destination blocked: {reason}")
        chosen = chosen or str(addr)
    assert chosen is not None
    return chosen

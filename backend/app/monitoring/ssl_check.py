"""TLS certificate inspection for HTTPS monitors."""

from __future__ import annotations

import socket
import ssl
from dataclasses import dataclass
from datetime import datetime

from cryptography import x509

from app.monitoring.http import unverified_ssl_context, verified_ssl_context
from app.security.redact import sanitize_message


@dataclass
class CertificateInfo:
    valid: bool
    expires_at: datetime | None
    issuer: str | None
    subject: str | None
    error: str | None


def _describe(der: bytes) -> tuple[datetime, str, str]:
    cert = x509.load_der_x509_certificate(der)
    return cert.not_valid_after_utc, cert.issuer.rfc4514_string()[:500], cert.subject.rfc4514_string()[:500]


def _peer_der(ip: str, port: int, hostname: str, ctx: ssl.SSLContext, timeout: float) -> bytes:
    with socket.create_connection((ip, port), timeout=timeout) as sock:
        with ctx.wrap_socket(sock, server_hostname=hostname) as tls:
            der = tls.getpeercert(binary_form=True)
            if not der:
                raise ssl.SSLError("Server did not present a certificate")
            return der


def inspect_certificate(hostname: str, ip: str, port: int, timeout: float = 10.0) -> CertificateInfo:
    """Connect to the already-validated ``ip`` and inspect the certificate for ``hostname``.

    Blocking; run it in a thread.
    """
    try:
        der = _peer_der(ip, port, hostname, verified_ssl_context(), timeout)
        expires, issuer, subject = _describe(der)
        return CertificateInfo(True, expires, issuer, subject, None)
    except ssl.SSLCertVerificationError as e:
        error = sanitize_message(f"Certificate verification failed: {e.verify_message or e}")
        try:
            der = _peer_der(ip, port, hostname, unverified_ssl_context(), timeout)
            expires, issuer, subject = _describe(der)
            return CertificateInfo(False, expires, issuer, subject, error)
        except (OSError, ValueError):
            return CertificateInfo(False, None, None, None, error)
    except (OSError, ValueError) as e:
        return CertificateInfo(False, None, None, None, sanitize_message(f"TLS connection failed: {e}"))

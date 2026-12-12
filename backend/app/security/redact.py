"""Helpers that keep secrets out of logs, API responses and stored errors."""

from __future__ import annotations

import re

SENSITIVE_HEADER_HINTS = ("authorization", "cookie", "token", "secret", "password", "api-key", "apikey", "key", "auth")
MASK = "********"

_URL_CREDENTIALS = re.compile(r"(https?://)[^/@\s]+@")
_QUERY_SECRETS = re.compile(r"((?:token|key|secret|password|signature|sig|apikey|api_key)=)[^&\s]+", re.IGNORECASE)
_TELEGRAM_BOT = re.compile(r"/bot[0-9]+:[A-Za-z0-9_-]+")


def is_sensitive_header(name: str) -> bool:
    lname = name.lower()
    return any(h in lname for h in SENSITIVE_HEADER_HINTS)


def sanitize_message(message: str, limit: int = 500) -> str:
    """Strip credentials from URLs/query strings and truncate."""
    message = _URL_CREDENTIALS.sub(r"\1***@", message)
    message = _QUERY_SECRETS.sub(r"\1***", message)
    message = _TELEGRAM_BOT.sub("/bot***", message)
    message = " ".join(message.split())
    return message[:limit]


def mask_url(url: str) -> str:
    """Show scheme + host of a secret URL (e.g. a webhook) and hide the rest."""
    m = re.match(r"^(https?://[^/]+)", url)
    return f"{m.group(1)}/{MASK}" if m else MASK

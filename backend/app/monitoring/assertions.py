"""Status-code expectations, keyword assertions and response fingerprinting."""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any

_STATUS_TOKEN = re.compile(r"^(?:([1-5])xx|(\d{3})(?:-(\d{3}))?)$", re.IGNORECASE)


def parse_status_ranges(spec: str) -> list[tuple[int, int]]:
    """Parse ``"200,201-204,3xx"`` into inclusive ranges. Raises ValueError."""
    ranges: list[tuple[int, int]] = []
    for raw in spec.split(","):
        token = raw.strip()
        if not token:
            continue
        m = _STATUS_TOKEN.match(token)
        if not m:
            raise ValueError(f"Invalid status code expression: {token!r}")
        if m.group(1):
            base = int(m.group(1)) * 100
            ranges.append((base, base + 99))
        else:
            lo = int(m.group(2))
            hi = int(m.group(3) or lo)
            if not (100 <= lo <= 599 and 100 <= hi <= 599 and lo <= hi):
                raise ValueError(f"Invalid status code range: {token!r}")
            ranges.append((lo, hi))
    if not ranges:
        raise ValueError("At least one expected status code is required")
    return ranges


def status_matches(status: int, spec: str) -> bool:
    return any(lo <= status <= hi for lo, hi in parse_status_ranges(spec))


def check_keyword(body: bytes, keyword: str, mode: str, truncated: bool) -> tuple[bool, str]:
    text = body.decode("utf-8", errors="replace")
    found = keyword in text
    if mode == "not_contains":
        if found:
            return False, f"Response contains forbidden keyword {keyword!r}"
        return True, f"Keyword {keyword!r} not present"
    if found:
        return True, f"Keyword {keyword!r} found"
    suffix = " (response was truncated at the size limit)" if truncated else ""
    return False, f"Keyword {keyword!r} not found in response{suffix}"


# --- JSON path handling -----------------------------------------------------

_PATH_TOKEN = re.compile(r"([^.\[\]]+)|\[(\d+)\]")


def split_path(path: str) -> list[str | int]:
    parts: list[str | int] = []
    for name, index in _PATH_TOKEN.findall(path.strip().lstrip("$").lstrip(".")):
        parts.append(int(index) if index else (int(name) if name.isdigit() else name))
    return parts


_MISSING = object()


def get_path(data: Any, path: str) -> Any:
    cur = data
    for part in split_path(path):
        if isinstance(part, int) and isinstance(cur, list):
            if part >= len(cur):
                return _MISSING
            cur = cur[part]
        elif isinstance(part, str) and isinstance(cur, dict):
            if part not in cur:
                return _MISSING
            cur = cur[part]
        else:
            return _MISSING
    return cur


def _remove_path(data: Any, parts: list[str | int]) -> None:
    if not parts:
        return
    head, rest = parts[0], parts[1:]
    if isinstance(data, dict) and isinstance(head, str) and head in data:
        if rest:
            _remove_path(data[head], rest)
        else:
            del data[head]
    elif isinstance(data, list) and isinstance(head, int) and head < len(data):
        if rest:
            _remove_path(data[head], rest)


def _remove_key_everywhere(data: Any, key: str) -> None:
    if isinstance(data, dict):
        data.pop(key, None)
        for v in data.values():
            _remove_key_everywhere(v, key)
    elif isinstance(data, list):
        for v in data:
            _remove_key_everywhere(v, key)


def normalise_json(data: Any, ignore_fields: list[str]) -> Any:
    """Drop ignored fields. A plain name is removed at any depth; a dotted path only there."""
    for field in ignore_fields:
        field = field.strip()
        if not field:
            continue
        if "." in field or "[" in field:
            _remove_path(data, split_path(field))
        else:
            _remove_key_everywhere(data, field)
    return data


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def fingerprint_response(
    body: bytes, content_type: str | None, json_paths: list[str], ignore_fields: list[str]
) -> tuple[str, dict[str, Any] | None]:
    """Return ``(sha256, selected_values)`` for change detection.

    * With ``json_paths``: only those values are compared (and returned so a
      change can be explained).
    * JSON bodies: ignored fields are removed and keys sorted before hashing.
    * Other bodies: whitespace is normalised before hashing.
    """
    parsed: Any = _MISSING
    looks_json = (content_type or "").lower().find("json") >= 0 or body.lstrip()[:1] in (b"{", b"[")
    if looks_json:
        try:
            parsed = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            parsed = _MISSING

    if json_paths and parsed is not _MISSING:
        selected: dict[str, Any] = {}
        for p in json_paths:
            v = get_path(parsed, p)
            selected[p] = None if v is _MISSING else v
        return hashlib.sha256(_canonical(selected).encode()).hexdigest(), selected

    if parsed is not _MISSING:
        normalised = normalise_json(parsed, ignore_fields)
        return hashlib.sha256(_canonical(normalised).encode()).hexdigest(), None

    text = " ".join(body.decode("utf-8", errors="replace").split())
    return hashlib.sha256(text.encode()).hexdigest(), None

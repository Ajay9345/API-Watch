"""Encryption of secrets at rest (Fernet: AES-128-CBC + HMAC-SHA256).

The key comes from ``ENCRYPTION_KEY``. When it is not set, a key is generated
once and stored in ``DATA_DIR/encryption.key`` (a persistent volume shared by
the backend and worker). Back this key up: without it, stored notification
credentials and monitor secrets cannot be decrypted.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
from functools import lru_cache
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings

log = logging.getLogger(__name__)


class DecryptionError(Exception):
    pass


def _derive(raw: str) -> bytes:
    """Accept a Fernet key directly, or derive one from an arbitrary secret string."""
    try:
        if len(base64.urlsafe_b64decode(raw.encode())) == 32:
            return raw.encode()
    except Exception:  # noqa: BLE001 - not base64, derive instead
        pass
    return base64.urlsafe_b64encode(hashlib.sha256(raw.encode()).digest())


def _load_or_create_key_file() -> bytes:
    data_dir = get_settings().data_dir
    data_dir.mkdir(parents=True, exist_ok=True)
    path = data_dir / "encryption.key"
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return path.read_bytes().strip()
    key = Fernet.generate_key()
    with os.fdopen(fd, "wb") as f:
        f.write(key)
    log.warning("Generated a new encryption key at %s. Back up this file.", path)
    return key


@lru_cache
def get_fernet() -> Fernet:
    configured = get_settings().encryption_key
    if configured is not None and configured.get_secret_value():
        return Fernet(_derive(configured.get_secret_value()))
    return Fernet(_load_or_create_key_file())


def key_source() -> str:
    configured = get_settings().encryption_key
    return "environment" if configured is not None and configured.get_secret_value() else "data_dir"


def encrypt_str(value: str) -> str:
    return get_fernet().encrypt(value.encode()).decode()


def decrypt_str(token: str) -> str:
    try:
        return get_fernet().decrypt(token.encode()).decode()
    except InvalidToken as e:
        raise DecryptionError("Unable to decrypt stored secret (wrong ENCRYPTION_KEY?)") from e


def encrypt_json(value: Any) -> str:
    return encrypt_str(json.dumps(value, separators=(",", ":")))


def decrypt_json(token: str | None, default: Any = None) -> Any:
    if not token:
        return default
    return json.loads(decrypt_str(token))

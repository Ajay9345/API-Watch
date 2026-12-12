"""Application configuration loaded from environment variables.

Every option can be set with an environment variable of the same name in
upper case (for example ``AUTH_ENABLED=true``). See ``.env.example`` and
``docs/configuration.md`` for the full reference.
"""

from __future__ import annotations

import ipaddress
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ALLOWED_INTERVALS = (60, 300, 600, 900, 1800, 3600)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    environment: Literal["production", "development", "test"] = "production"
    log_level: str = "INFO"

    # Database
    database_url: str = "postgresql+psycopg://apiwatch:apiwatch@localhost:5432/apiwatch"
    db_pool_size: int = 5
    db_max_overflow: int = 5

    # Persistent data directory (stores the generated encryption key when
    # ENCRYPTION_KEY is not provided). Must be shared by backend and worker.
    data_dir: Path = Path("/data")
    encryption_key: SecretStr | None = None

    # Authentication
    auth_enabled: bool = False
    admin_username: str | None = None
    admin_password: SecretStr | None = None
    session_ttl_hours: int = 168
    cookie_secure: Literal["auto", "true", "false"] = "auto"
    login_rate_limit_per_minute: int = 5

    # HTTP API
    cors_origins: str = ""
    api_rate_limit_per_minute: int = 600
    max_request_body_bytes: int = 1_048_576

    # Outbound request safety (SSRF protection)
    allow_private_networks: bool = False
    allowed_private_cidrs: str = ""

    # Monitoring engine
    worker_poll_interval: float = 5.0
    worker_max_concurrency: int = 20
    worker_global_timeout: float = 60.0
    worker_lease_seconds: int = 120
    max_timeout_seconds: int = 60
    min_interval_seconds: int = 60
    max_response_body_bytes: int = 1_048_576
    max_redirects: int = 5
    retry_delay_seconds: int = 30
    ssl_check_interval_hours: int = 6
    user_agent: str = "APIWatch/0.1 (+self-hosted monitoring)"

    # Notifications
    notification_max_attempts: int = 5
    notification_rate_limit_per_minute: int = 20

    @field_validator("database_url")
    @classmethod
    def _normalise_db_url(cls, v: str) -> str:
        if v.startswith("postgres://"):
            v = "postgresql://" + v[len("postgres://") :]
        if v.startswith("postgresql://"):
            v = "postgresql+psycopg://" + v[len("postgresql://") :]
        return v

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def private_network_allowlist(self) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
        nets: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
        for raw in self.allowed_private_cidrs.split(","):
            raw = raw.strip()
            if raw:
                nets.append(ipaddress.ip_network(raw, strict=False))
        return nets

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()

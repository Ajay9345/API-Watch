"""Pydantic request/response schemas."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.config import ALLOWED_INTERVALS, get_settings
from app.models import CHANNEL_TYPES, EVENT_TYPES, HTTP_METHODS
from app.monitoring.assertions import parse_status_ranges
from app.security.ssrf import BlockedDestinationError, validate_url_static

T = TypeVar("T")

HttpMethod = Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
assert set(HttpMethod.__args__) == set(HTTP_METHODS)  # type: ignore[attr-defined]

_HEADER_NAME = re.compile(r"^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$")
FORBIDDEN_HEADERS = {"host", "content-length", "transfer-encoding", "connection", "upgrade", "te", "trailer"}


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class HeaderItem(BaseModel):
    name: str
    value: str = Field(max_length=4096)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not _HEADER_NAME.match(v):
            raise ValueError("Invalid header name")
        if v.lower() in FORBIDDEN_HEADERS:
            raise ValueError(f"The {v} header is managed automatically")
        return v

    @field_validator("value")
    @classmethod
    def _value(cls, v: str) -> str:
        if "\r" in v or "\n" in v:
            raise ValueError("Header values cannot contain line breaks")
        return v


class MonitorBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=1, max_length=2048)
    method: HttpMethod = "GET"
    interval_seconds: int = 300
    timeout_seconds: int = Field(default=10, ge=1, le=300)
    retries: int = Field(default=1, ge=0, le=10)
    expected_status_codes: str = Field(default="200", max_length=200)
    follow_redirects: bool = True
    verify_tls: bool = True
    headers: list[HeaderItem] = Field(default_factory=list, max_length=30)
    body: str | None = Field(default=None, max_length=65536)
    body_content_type: str | None = Field(default=None, max_length=100)
    auth_type: Literal["none", "basic", "bearer"] = "none"
    auth_username: str | None = Field(default=None, max_length=200)
    keyword: str | None = Field(default=None, max_length=500)
    keyword_mode: Literal["contains", "not_contains"] = "contains"
    degraded_threshold_ms: int | None = Field(default=None, ge=1, le=600_000)
    change_detection_enabled: bool = False
    change_json_paths: list[str] = Field(default_factory=list, max_length=20)
    change_ignore_fields: list[str] = Field(default_factory=list, max_length=50)
    ssl_check_enabled: bool = True
    tags: list[str] = Field(default_factory=list, max_length=20)
    notification_channel_ids: list[int] = Field(default_factory=list, max_length=50)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name is required")
        return v

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        v = v.strip()
        try:
            validate_url_static(v)
        except BlockedDestinationError as e:
            raise ValueError(str(e)) from e
        return v

    @field_validator("interval_seconds")
    @classmethod
    def _interval(cls, v: int) -> int:
        if v not in ALLOWED_INTERVALS:
            raise ValueError(f"Interval must be one of {', '.join(str(i // 60) for i in ALLOWED_INTERVALS)} minutes")
        minimum = get_settings().min_interval_seconds
        if v < minimum:
            raise ValueError(f"This installation allows intervals of at least {minimum // 60} minute(s)")
        return v

    @field_validator("timeout_seconds")
    @classmethod
    def _timeout(cls, v: int) -> int:
        maximum = get_settings().max_timeout_seconds
        if v > maximum:
            raise ValueError(f"Timeout cannot exceed {maximum} seconds on this installation")
        return v

    @field_validator("expected_status_codes")
    @classmethod
    def _codes(cls, v: str) -> str:
        v = ",".join(p.strip() for p in v.split(",") if p.strip())
        parse_status_ranges(v)
        return v

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for t in v:
            t = t.strip().lower()[:40]
            if t and t not in out:
                out.append(t)
        return out

    @field_validator("change_json_paths", "change_ignore_fields")
    @classmethod
    def _paths(cls, v: list[str]) -> list[str]:
        out = [p.strip()[:200] for p in v if p.strip()]
        return list(dict.fromkeys(out))

    @field_validator("keyword", "body", "body_content_type", "auth_username")
    @classmethod
    def _empty_to_none(cls, v: str | None) -> str | None:
        return v if v not in ("", None) else None


class MonitorCreate(MonitorBase):
    auth_secret: str | None = Field(default=None, max_length=4096)
    enabled: bool = True

    @model_validator(mode="after")
    def _auth(self) -> MonitorCreate:
        if self.auth_type == "basic" and not self.auth_username:
            raise ValueError("Basic authentication requires a username")
        if self.auth_type == "bearer" and not self.auth_secret:
            raise ValueError("Bearer authentication requires a token")
        return self


class MonitorUpdate(MonitorBase):
    # None keeps the stored secret; an empty string clears it.
    auth_secret: str | None = Field(default=None, max_length=4096)


class SSLInfo(BaseModel):
    valid: bool | None
    expires_at: datetime | None
    days_remaining: int | None
    issuer: str | None
    subject: str | None
    error: str | None
    checked_at: datetime | None


class MonitorOut(BaseModel):
    id: int
    name: str
    url: str
    method: str
    enabled: bool
    interval_seconds: int
    timeout_seconds: int
    retries: int
    expected_status_codes: str
    follow_redirects: bool
    verify_tls: bool
    headers: list[HeaderItem]
    body: str | None
    body_content_type: str | None
    auth_type: str
    auth_username: str | None
    has_auth_secret: bool
    keyword: str | None
    keyword_mode: str
    degraded_threshold_ms: int | None
    change_detection_enabled: bool
    change_json_paths: list[str]
    change_ignore_fields: list[str]
    baseline_created_at: datetime | None
    ssl_check_enabled: bool
    ssl: SSLInfo | None
    tags: list[str]
    notification_channel_ids: list[int]
    status: str
    next_check_at: datetime | None
    last_checked_at: datetime | None
    last_status_code: int | None
    last_response_time_ms: int | None
    last_error: str | None
    last_error_category: str | None
    consecutive_failures: int
    content_changed: bool
    uptime_24h: float | None = None
    created_at: datetime
    updated_at: datetime | None


class CheckOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    monitor_id: int
    checked_at: datetime
    success: bool
    status_code: int | None
    response_time_ms: int | None
    error_category: str | None
    error_message: str | None
    response_size: int | None
    response_headers: dict[str, str] | None
    assertion_passed: bool | None
    assertion_message: str | None
    content_changed: bool
    is_manual: bool


class RecentCheckOut(CheckOut):
    monitor_name: str


class UptimeStats(BaseModel):
    period: str
    uptime_percentage: float | None
    total_checks: int
    successful_checks: int
    failed_checks: int
    avg_response_time_ms: float | None
    min_response_time_ms: int | None
    max_response_time_ms: int | None


class ResponseTimePoint(BaseModel):
    timestamp: datetime
    avg_ms: float | None
    min_ms: int | None
    max_ms: int | None
    checks: int
    failures: int
    uptime_percentage: float | None


class IncidentOut(BaseModel):
    id: int
    monitor_id: int
    monitor_name: str
    monitor_url: str
    type: str
    condition: str
    status: str
    started_at: datetime
    last_failure_at: datetime
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    resolution: str | None
    duration_seconds: int
    failure_count: int
    error_category: str | None
    error_message: str | None
    last_status_code: int | None


ChannelType = Literal["email", "telegram", "discord", "slack", "webhook"]
EventType = Literal["monitor_down", "monitor_recovered", "slow_response", "response_changed", "ssl_expiry"]
assert set(ChannelType.__args__) == set(CHANNEL_TYPES)  # type: ignore[attr-defined]
assert set(EventType.__args__) | {"test"} == set(EVENT_TYPES)  # type: ignore[attr-defined]


DEFAULT_EVENTS: tuple[EventType, ...] = ("monitor_down", "monitor_recovered", "response_changed", "ssl_expiry")


class ChannelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    type: ChannelType
    enabled: bool = True
    config: dict[str, Any]
    events: list[EventType] = Field(default_factory=lambda: list(DEFAULT_EVENTS))
    apply_to_all_monitors: bool = True


class ChannelUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    enabled: bool = True
    # Secret fields that are omitted or null keep their stored value.
    config: dict[str, Any]
    events: list[EventType]
    apply_to_all_monitors: bool = True


class ChannelOut(BaseModel):
    id: int
    name: str
    type: str
    enabled: bool
    config: dict[str, Any]
    secrets_set: dict[str, bool]
    events: list[str]
    apply_to_all_monitors: bool
    created_at: datetime
    updated_at: datetime | None


class NotificationEventOut(BaseModel):
    id: int
    channel_id: int | None
    channel_name: str | None
    channel_type: str | None
    monitor_id: int | None
    incident_id: int | None
    event_type: str
    title: str
    status: str
    attempts: int
    last_error: str | None
    created_at: datetime
    sent_at: datetime | None


class SettingsOut(BaseModel):
    version: str
    onboarding_completed: bool
    retention_days: int
    default_interval_seconds: int
    default_timeout_seconds: int
    default_retries: int
    ssl_expiry_thresholds: list[int]
    allowed_intervals: list[int]
    min_interval_seconds: int
    max_timeout_seconds: int
    auth_enabled: bool
    allow_private_networks: bool
    allowed_private_cidrs: list[str]
    encryption_key_source: str
    worker_heartbeat_at: datetime | None
    worker_max_concurrency: int
    worker_poll_interval: float
    environment: str
    database: str


class SettingsUpdate(BaseModel):
    retention_days: int = Field(ge=1, le=3650)
    default_interval_seconds: int
    default_timeout_seconds: int = Field(ge=1, le=300)
    default_retries: int = Field(ge=0, le=10)
    ssl_expiry_thresholds: list[int] = Field(max_length=10)

    @field_validator("default_interval_seconds")
    @classmethod
    def _interval(cls, v: int) -> int:
        if v not in ALLOWED_INTERVALS:
            raise ValueError("Unsupported interval")
        return v

    @field_validator("ssl_expiry_thresholds")
    @classmethod
    def _thresholds(cls, v: list[int]) -> list[int]:
        if any(t < 1 or t > 365 for t in v):
            raise ValueError("Thresholds must be between 1 and 365 days")
        return sorted(set(v), reverse=True)


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=1024)


class SetupAdminIn(BaseModel):
    setup_token: str = Field(min_length=1, max_length=200)
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: str = Field(min_length=12, max_length=1024)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=12, max_length=1024)


class AuthStatus(BaseModel):
    auth_enabled: bool
    authenticated: bool
    username: str | None
    admin_exists: bool
    onboarding_completed: bool
    csrf_token: str | None = None

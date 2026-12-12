"""SQLAlchemy models. All timestamps are timezone-aware UTC."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, utcnow

# --- Enumerations (stored as plain strings, enforced with CHECK constraints) ---

HTTP_METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")
MONITOR_STATUSES = ("pending", "up", "down", "degraded", "paused")
INCIDENT_STATUSES = ("open", "acknowledged", "resolved")
INCIDENT_TYPES = (
    "unavailable",
    "timeout",
    "dns_failure",
    "ssl_failure",
    "unexpected_status",
    "assertion_failure",
    "content_changed",
)
INCIDENT_CONDITIONS = ("availability", "content")
ERROR_CATEGORIES = (
    "timeout",
    "dns",
    "connection_refused",
    "connection_error",
    "ssl",
    "http_status",
    "invalid_response",
    "assertion",
    "blocked",
    "too_many_redirects",
    "unexpected",
)
CHANNEL_TYPES = ("email", "telegram", "discord", "slack", "webhook")
EVENT_TYPES = ("monitor_down", "monitor_recovered", "slow_response", "response_changed", "ssl_expiry", "test")
DELIVERY_STATUSES = ("pending", "sending", "sent", "failed", "suppressed")


def _in(col: str, values: tuple[str, ...]) -> str:
    return f"{col} IN ({', '.join(repr(v) for v in values)})"


class ApplicationSettings(Base):
    """Single-row table (id = 1) holding settings editable from the UI."""

    __tablename__ = "application_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    retention_days: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    default_interval_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    default_timeout_seconds: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    default_retries: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    ssl_expiry_thresholds: Mapped[list[int]] = mapped_column(JSON, default=lambda: [30, 14, 7, 3], nullable=False)
    setup_token_hash: Mapped[str | None] = mapped_column(String(128))
    worker_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (
        CheckConstraint("id = 1", name="single_row"),
        CheckConstraint("retention_days BETWEEN 1 AND 3650", name="retention_range"),
    )


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminSession(Base):
    __tablename__ = "admin_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    csrf_token: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)

    user: Mapped[AdminUser] = relationship()


monitor_channels = Table(
    "monitor_notification_channels",
    Base.metadata,
    Column("monitor_id", ForeignKey("monitors.id", ondelete="CASCADE"), primary_key=True),
    Column("channel_id", ForeignKey("notification_channels.id", ondelete="CASCADE"), primary_key=True),
)


class Monitor(Base):
    __tablename__ = "monitors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    method: Mapped[str] = mapped_column(String(10), default="GET", nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    interval_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    retries: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    expected_status_codes: Mapped[str] = mapped_column(String(200), default="200", nullable=False)
    follow_redirects: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    verify_tls: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Request configuration. Headers, body and auth secrets are encrypted at rest.
    headers_encrypted: Mapped[str | None] = mapped_column(Text)
    body_encrypted: Mapped[str | None] = mapped_column(Text)
    body_content_type: Mapped[str | None] = mapped_column(String(100))
    auth_type: Mapped[str] = mapped_column(String(10), default="none", nullable=False)
    auth_username: Mapped[str | None] = mapped_column(String(200))
    auth_secret_encrypted: Mapped[str | None] = mapped_column(Text)

    # Assertions
    keyword: Mapped[str | None] = mapped_column(String(500))
    keyword_mode: Mapped[str] = mapped_column(String(15), default="contains", nullable=False)
    degraded_threshold_ms: Mapped[int | None] = mapped_column(Integer)

    # Response change detection
    change_detection_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    change_json_paths: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    change_ignore_fields: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    # SSL
    ssl_check_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    ssl_valid: Mapped[bool | None] = mapped_column(Boolean)
    ssl_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ssl_issuer: Mapped[str | None] = mapped_column(String(500))
    ssl_subject: Mapped[str | None] = mapped_column(String(500))
    ssl_error: Mapped[str | None] = mapped_column(String(500))
    ssl_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    # Scheduling + current state
    status: Mapped[str] = mapped_column(String(10), default="pending", nullable=False)
    next_check_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_status_code: Mapped[int | None] = mapped_column(Integer)
    last_response_time_ms: Mapped[int | None] = mapped_column(Integer)
    last_error: Mapped[str | None] = mapped_column(String(500))
    last_error_category: Mapped[str | None] = mapped_column(String(30))
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consecutive_successes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    slow: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    content_changed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    channels: Mapped[list[NotificationChannel]] = relationship(secondary=monitor_channels, lazy="selectin")
    baseline: Mapped[ResponseBaseline | None] = relationship(
        back_populates="monitor", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )

    __table_args__ = (
        CheckConstraint(_in("method", HTTP_METHODS), name="monitor_method"),
        CheckConstraint(_in("status", MONITOR_STATUSES), name="monitor_status"),
        CheckConstraint("auth_type IN ('none', 'basic', 'bearer')", name="monitor_auth_type"),
        CheckConstraint("keyword_mode IN ('contains', 'not_contains')", name="monitor_keyword_mode"),
        CheckConstraint("interval_seconds >= 10", name="monitor_interval_min"),
        CheckConstraint("timeout_seconds BETWEEN 1 AND 300", name="monitor_timeout_range"),
        CheckConstraint("retries BETWEEN 0 AND 10", name="monitor_retries_range"),
        Index("ix_monitors_due", "next_check_at", postgresql_where=text("enabled")),
        Index("ix_monitors_status", "status"),
    )


class MonitorCheck(Base):
    __tablename__ = "monitor_checks"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    monitor_id: Mapped[int] = mapped_column(ForeignKey("monitors.id", ondelete="CASCADE"), nullable=False)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    status_code: Mapped[int | None] = mapped_column(Integer)
    response_time_ms: Mapped[int | None] = mapped_column(Integer)
    error_category: Mapped[str | None] = mapped_column(String(30))
    error_message: Mapped[str | None] = mapped_column(String(500))
    response_size: Mapped[int | None] = mapped_column(BigInteger)
    response_headers: Mapped[dict[str, str] | None] = mapped_column(JSON)
    assertion_passed: Mapped[bool | None] = mapped_column(Boolean)
    assertion_message: Mapped[str | None] = mapped_column(String(500))
    content_changed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    fingerprint: Mapped[str | None] = mapped_column(String(64))
    is_manual: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "error_category IS NULL OR " + _in("error_category", ERROR_CATEGORIES), name="check_error_category"
        ),
        Index("ix_checks_monitor_time", "monitor_id", "checked_at"),
        Index("ix_checks_time", "checked_at"),
    )


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    monitor_id: Mapped[int] = mapped_column(ForeignKey("monitors.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    condition: Mapped[str] = mapped_column(String(20), nullable=False, default="availability")
    status: Mapped[str] = mapped_column(String(15), default="open", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_failure_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolution: Mapped[str | None] = mapped_column(String(20))  # "automatic" | "manual" | "baseline_reset"
    failure_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    error_category: Mapped[str | None] = mapped_column(String(30))
    error_message: Mapped[str | None] = mapped_column(String(500))
    last_status_code: Mapped[int | None] = mapped_column(Integer)

    monitor: Mapped[Monitor] = relationship(lazy="joined")

    @property
    def duration_seconds(self) -> int:
        end = self.resolved_at or utcnow()
        return max(0, int((end - self.started_at).total_seconds()))

    __table_args__ = (
        CheckConstraint(_in("status", INCIDENT_STATUSES), name="incident_status"),
        CheckConstraint(_in("type", INCIDENT_TYPES), name="incident_type"),
        CheckConstraint(_in("condition", INCIDENT_CONDITIONS), name="incident_condition"),
        # At most one active incident per monitor and condition.
        Index(
            "uq_incidents_active",
            "monitor_id",
            "condition",
            unique=True,
            postgresql_where=text("status <> 'resolved'"),
        ),
        Index("ix_incidents_status", "status", "started_at"),
        Index("ix_incidents_monitor", "monitor_id", "started_at"),
    )


class NotificationChannel(Base):
    __tablename__ = "notification_channels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    config_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    events: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    apply_to_all_monitors: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (CheckConstraint(_in("type", CHANNEL_TYPES), name="channel_type"),)


class NotificationEvent(Base):
    """A notification queued for (or delivered to) one channel."""

    __tablename__ = "notification_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    channel_id: Mapped[int | None] = mapped_column(ForeignKey("notification_channels.id", ondelete="CASCADE"))
    monitor_id: Mapped[int | None] = mapped_column(ForeignKey("monitors.id", ondelete="SET NULL"))
    incident_id: Mapped[int | None] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"))
    event_type: Mapped[str] = mapped_column(String(30), nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    dedupe_key: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(15), default="pending", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_error: Mapped[str | None] = mapped_column(String(500))
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    channel: Mapped[NotificationChannel | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint(_in("event_type", EVENT_TYPES), name="event_type"),
        CheckConstraint(_in("status", DELIVERY_STATUSES), name="event_status"),
        Index("uq_notification_dedupe", "channel_id", "dedupe_key", unique=True),
        Index("ix_notification_pending", "next_attempt_at", postgresql_where=text("status = 'pending'")),
        Index("ix_notification_created", "created_at"),
    )


class ResponseBaseline(Base):
    __tablename__ = "response_baselines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    monitor_id: Mapped[int] = mapped_column(ForeignKey("monitors.id", ondelete="CASCADE"), unique=True, nullable=False)
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    # Only the values of JSON paths the user explicitly selected (never full bodies).
    selected_values: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    monitor: Mapped[Monitor] = relationship(back_populates="baseline")


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str | None] = mapped_column(String(32))
    target_id: Mapped[int | None] = mapped_column(Integer)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

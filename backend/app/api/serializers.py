"""Model → schema conversion (masks secrets)."""

from __future__ import annotations

from typing import Any

from app.db import utcnow
from app.models import Incident, Monitor, NotificationChannel, NotificationEvent
from app.notifications.providers import SECRET_FIELDS
from app.schemas import ChannelOut, HeaderItem, IncidentOut, MonitorOut, NotificationEventOut, SSLInfo
from app.security.crypto import DecryptionError, decrypt_json, decrypt_str
from app.security.redact import MASK, is_sensitive_header, mask_url


def monitor_headers(monitor: Monitor) -> list[dict[str, str]]:
    try:
        return list(decrypt_json(monitor.headers_encrypted, []))
    except DecryptionError:
        return []


def monitor_out(monitor: Monitor, uptime_24h: float | None = None) -> MonitorOut:
    headers = [
        HeaderItem.model_construct(name=h["name"], value=MASK if is_sensitive_header(h["name"]) else h["value"])
        for h in monitor_headers(monitor)
    ]
    try:
        body = decrypt_str(monitor.body_encrypted) if monitor.body_encrypted else None
    except DecryptionError:
        body = None
    ssl = None
    if monitor.url.lower().startswith("https://") and monitor.ssl_checked_at is not None:
        days = None
        if monitor.ssl_expires_at is not None:
            days = int((monitor.ssl_expires_at - utcnow()).total_seconds() // 86400)
        ssl = SSLInfo(
            valid=monitor.ssl_valid,
            expires_at=monitor.ssl_expires_at,
            days_remaining=days,
            issuer=monitor.ssl_issuer,
            subject=monitor.ssl_subject,
            error=monitor.ssl_error,
            checked_at=monitor.ssl_checked_at,
        )
    return MonitorOut(
        id=monitor.id,
        name=monitor.name,
        url=monitor.url,
        method=monitor.method,
        enabled=monitor.enabled,
        interval_seconds=monitor.interval_seconds,
        timeout_seconds=monitor.timeout_seconds,
        retries=monitor.retries,
        expected_status_codes=monitor.expected_status_codes,
        follow_redirects=monitor.follow_redirects,
        verify_tls=monitor.verify_tls,
        headers=headers,
        body=body,
        body_content_type=monitor.body_content_type,
        auth_type=monitor.auth_type,
        auth_username=monitor.auth_username,
        has_auth_secret=bool(monitor.auth_secret_encrypted),
        keyword=monitor.keyword,
        keyword_mode=monitor.keyword_mode,
        degraded_threshold_ms=monitor.degraded_threshold_ms,
        change_detection_enabled=monitor.change_detection_enabled,
        change_json_paths=list(monitor.change_json_paths or []),
        change_ignore_fields=list(monitor.change_ignore_fields or []),
        baseline_created_at=monitor.baseline.created_at if monitor.baseline else None,
        ssl_check_enabled=monitor.ssl_check_enabled,
        ssl=ssl,
        tags=list(monitor.tags or []),
        notification_channel_ids=[c.id for c in monitor.channels],
        status=monitor.status,
        next_check_at=monitor.next_check_at,
        last_checked_at=monitor.last_checked_at,
        last_status_code=monitor.last_status_code,
        last_response_time_ms=monitor.last_response_time_ms,
        last_error=monitor.last_error,
        last_error_category=monitor.last_error_category,
        consecutive_failures=monitor.consecutive_failures,
        content_changed=monitor.content_changed,
        uptime_24h=uptime_24h,
        created_at=monitor.created_at,
        updated_at=monitor.updated_at,
    )


def incident_out(incident: Incident) -> IncidentOut:
    return IncidentOut(
        id=incident.id,
        monitor_id=incident.monitor_id,
        monitor_name=incident.monitor.name,
        monitor_url=incident.monitor.url,
        type=incident.type,
        condition=incident.condition,
        status=incident.status,
        started_at=incident.started_at,
        last_failure_at=incident.last_failure_at,
        acknowledged_at=incident.acknowledged_at,
        resolved_at=incident.resolved_at,
        resolution=incident.resolution,
        duration_seconds=incident.duration_seconds,
        failure_count=incident.failure_count,
        error_category=incident.error_category,
        error_message=incident.error_message,
        last_status_code=incident.last_status_code,
    )


def masked_channel_config(channel_type: str, config: dict[str, Any]) -> tuple[dict[str, Any], dict[str, bool]]:
    public: dict[str, Any] = {}
    secrets_set: dict[str, bool] = {}
    for key, value in config.items():
        if key in SECRET_FIELDS.get(channel_type, ()):
            secrets_set[key] = bool(value)
            if key == "webhook_url" and isinstance(value, str) and value:
                public[key] = mask_url(value)  # host only, so users can tell channels apart
            else:
                public[key] = None
        else:
            public[key] = value
    for key in SECRET_FIELDS.get(channel_type, ()):
        secrets_set.setdefault(key, False)
    return public, secrets_set


def channel_out(channel: NotificationChannel) -> ChannelOut:
    try:
        config = decrypt_json(channel.config_encrypted, {})
    except DecryptionError:
        config = {}
    public, secrets_set = masked_channel_config(channel.type, config)
    return ChannelOut(
        id=channel.id,
        name=channel.name,
        type=channel.type,
        enabled=channel.enabled,
        config=public,
        secrets_set=secrets_set,
        events=list(channel.events or []),
        apply_to_all_monitors=channel.apply_to_all_monitors,
        created_at=channel.created_at,
        updated_at=channel.updated_at,
    )


def event_out(ev: NotificationEvent) -> NotificationEventOut:
    return NotificationEventOut(
        id=ev.id,
        channel_id=ev.channel_id,
        channel_name=ev.channel.name if ev.channel else None,
        channel_type=ev.channel.type if ev.channel else None,
        monitor_id=ev.monitor_id,
        incident_id=ev.incident_id,
        event_type=ev.event_type,
        title=ev.title,
        status=ev.status,
        attempts=ev.attempts,
        last_error=ev.last_error,
        created_at=ev.created_at,
        sent_at=ev.sent_at,
    )

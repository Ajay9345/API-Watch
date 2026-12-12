"""Applying check outcomes to persistent state.

Every outcome is processed while holding a row lock on its monitor
(``SELECT ... FOR UPDATE``), so the worker and manual checks triggered from
the API never race each other. Incident uniqueness is additionally enforced
by a partial unique index (one active incident per monitor and condition).
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import utcnow
from app.models import ApplicationSettings, Incident, Monitor, MonitorCheck, ResponseBaseline
from app.monitoring.checker import CheckOutcome, MonitorSpec
from app.notifications.queue import enqueue_notification
from app.security.crypto import decrypt_json, decrypt_str

log = logging.getLogger(__name__)

INCIDENT_TYPE_FOR_CATEGORY = {
    "timeout": "timeout",
    "dns": "dns_failure",
    "ssl": "ssl_failure",
    "http_status": "unexpected_status",
    "assertion": "assertion_failure",
}

INCIDENT_LABELS = {
    "unavailable": "Endpoint unavailable",
    "timeout": "Timeout",
    "dns_failure": "DNS failure",
    "ssl_failure": "SSL/TLS failure",
    "unexpected_status": "Unexpected status code",
    "assertion_failure": "Response assertion failed",
    "content_changed": "Response content changed",
}


def spec_from_monitor(monitor: Monitor, *, ssl_due: bool) -> MonitorSpec:
    """Build a detached, decrypted snapshot. Raises DecryptionError on bad keys."""
    headers: dict[str, str] = {h["name"]: h["value"] for h in decrypt_json(monitor.headers_encrypted, [])}
    return MonitorSpec(
        id=monitor.id,
        url=monitor.url,
        method=monitor.method,
        timeout_seconds=monitor.timeout_seconds,
        expected_status_codes=monitor.expected_status_codes,
        headers=headers,
        body=decrypt_str(monitor.body_encrypted) if monitor.body_encrypted else None,
        body_content_type=monitor.body_content_type,
        auth_type=monitor.auth_type,
        auth_username=monitor.auth_username,
        auth_secret=decrypt_str(monitor.auth_secret_encrypted) if monitor.auth_secret_encrypted else None,
        keyword=monitor.keyword,
        keyword_mode=monitor.keyword_mode,
        follow_redirects=monitor.follow_redirects,
        verify_tls=monitor.verify_tls,
        change_detection_enabled=monitor.change_detection_enabled,
        change_json_paths=list(monitor.change_json_paths or []),
        change_ignore_fields=list(monitor.change_ignore_fields or []),
        ssl_due=ssl_due,
    )


def ssl_due(monitor: Monitor, now: datetime) -> bool:
    if not monitor.ssl_check_enabled or not monitor.url.lower().startswith("https://"):
        return False
    if monitor.ssl_checked_at is None:
        return True
    return monitor.ssl_checked_at <= now - timedelta(hours=get_settings().ssl_check_interval_hours)


def active_incident(session: Session, monitor_id: int, condition: str) -> Incident | None:
    return session.scalar(
        select(Incident).where(
            Incident.monitor_id == monitor_id, Incident.condition == condition, Incident.status != "resolved"
        )
    )


def resolve_incident(incident: Incident, at: datetime, resolution: str) -> None:
    incident.status = "resolved"
    incident.resolved_at = at
    incident.resolution = resolution


def _describe_change(old: dict[str, Any] | None, new: dict[str, Any] | None) -> str:
    if old is None or new is None:
        return "Response body differs from the saved baseline"
    changed = [k for k in new if old.get(k) != new.get(k)]
    if not changed:
        return "Response differs from the saved baseline"
    parts = [f"{k}: {str(old.get(k))[:60]} -> {str(new.get(k))[:60]}" for k in changed[:5]]
    return "Changed fields: " + "; ".join(parts)


def record_outcome(session: Session, monitor_id: int, outcome: CheckOutcome, *, manual: bool) -> MonitorCheck | None:
    """Persist a check and apply status, incident and notification transitions.

    Must be called inside a transaction; the caller commits.
    """
    monitor = session.get(Monitor, monitor_id, with_for_update=True, populate_existing=True)
    if monitor is None:
        return None

    check = MonitorCheck(
        monitor_id=monitor.id,
        checked_at=outcome.checked_at,
        success=outcome.success,
        status_code=outcome.status_code,
        response_time_ms=outcome.response_time_ms,
        error_category=outcome.error_category,
        error_message=outcome.error_message,
        response_size=outcome.response_size,
        response_headers=outcome.response_headers,
        assertion_passed=outcome.assertion_passed,
        assertion_message=outcome.assertion_message,
        fingerprint=outcome.fingerprint,
        is_manual=manual,
    )
    session.add(check)

    monitor.last_checked_at = outcome.checked_at
    monitor.last_status_code = outcome.status_code
    monitor.last_response_time_ms = outcome.response_time_ms
    monitor.last_error = outcome.error_message
    monitor.last_error_category = outcome.error_category

    if outcome.certificate is not None:
        _apply_certificate(session, monitor, outcome)

    if not monitor.enabled:
        # Paused monitors only record manual observations; they never open incidents.
        monitor.status = "paused"
        session.flush()
        return check

    if outcome.success:
        _apply_success(session, monitor, check, outcome)
    else:
        _apply_failure(session, monitor, outcome)
    session.flush()
    return check


def _apply_success(session: Session, monitor: Monitor, check: MonitorCheck, outcome: CheckOutcome) -> None:
    now = outcome.checked_at
    monitor.consecutive_failures = 0
    monitor.consecutive_successes += 1

    incident = active_incident(session, monitor.id, "availability")
    if incident is not None:
        resolve_incident(incident, now, "automatic")
        session.flush()
        enqueue_notification(
            session,
            monitor=monitor,
            event_type="monitor_recovered",
            title=f"[Recovered] {monitor.name}",
            message=(
                f"{monitor.name} is responding again (HTTP {outcome.status_code}, {outcome.response_time_ms} ms). "
                f"Downtime: {_human_duration(incident.duration_seconds)}."
            ),
            dedupe_key=f"recovered:{incident.id}",
            incident_id=incident.id,
        )

    slow = bool(
        monitor.degraded_threshold_ms
        and outcome.response_time_ms is not None
        and outcome.response_time_ms > monitor.degraded_threshold_ms
    )
    if slow and not monitor.slow:
        enqueue_notification(
            session,
            monitor=monitor,
            event_type="slow_response",
            title=f"[Slow] {monitor.name}",
            message=(
                f"{monitor.name} responded in {outcome.response_time_ms} ms, above the "
                f"{monitor.degraded_threshold_ms} ms threshold."
            ),
            dedupe_key=f"slow:{monitor.id}:{now.isoformat()}",
        )
    monitor.slow = slow

    if monitor.change_detection_enabled and outcome.fingerprint:
        _apply_change_detection(session, monitor, check, outcome)
    elif not monitor.change_detection_enabled:
        monitor.content_changed = False

    monitor.status = "degraded" if (monitor.slow or monitor.content_changed) else "up"


def _apply_change_detection(session: Session, monitor: Monitor, check: MonitorCheck, outcome: CheckOutcome) -> None:
    now = outcome.checked_at
    assert outcome.fingerprint is not None
    baseline = session.scalar(select(ResponseBaseline).where(ResponseBaseline.monitor_id == monitor.id))
    if baseline is None:
        session.add(
            ResponseBaseline(
                monitor_id=monitor.id, fingerprint=outcome.fingerprint, selected_values=outcome.selected_values
            )
        )
        monitor.content_changed = False
        return

    incident = active_incident(session, monitor.id, "content")
    if baseline.fingerprint == outcome.fingerprint:
        monitor.content_changed = False
        if incident is not None:
            resolve_incident(incident, now, "automatic")
        return

    check.content_changed = True
    monitor.content_changed = True
    description = _describe_change(baseline.selected_values, outcome.selected_values)
    if incident is not None:
        incident.failure_count += 1
        incident.last_failure_at = now
        incident.error_message = description[:500]
        return
    incident = Incident(
        monitor_id=monitor.id,
        type="content_changed",
        condition="content",
        status="open",
        started_at=now,
        last_failure_at=now,
        failure_count=1,
        error_message=description[:500],
        last_status_code=outcome.status_code,
    )
    session.add(incident)
    session.flush()
    enqueue_notification(
        session,
        monitor=monitor,
        event_type="response_changed",
        title=f"[Changed] {monitor.name}",
        message=f"The response of {monitor.name} changed. {description}",
        dedupe_key=f"changed:{incident.id}",
        incident_id=incident.id,
    )


def _apply_failure(session: Session, monitor: Monitor, outcome: CheckOutcome) -> None:
    now = outcome.checked_at
    monitor.consecutive_successes = 0
    monitor.consecutive_failures += 1
    monitor.slow = False

    if monitor.consecutive_failures <= monitor.retries:
        # Unconfirmed failure: keep the current status and retry soon.
        return

    monitor.status = "down"
    incident = active_incident(session, monitor.id, "availability")
    if incident is not None:
        incident.failure_count += 1
        incident.last_failure_at = now
        incident.error_category = outcome.error_category
        incident.error_message = outcome.error_message
        incident.last_status_code = outcome.status_code
        return

    incident_type = INCIDENT_TYPE_FOR_CATEGORY.get(outcome.error_category or "", "unavailable")
    incident = Incident(
        monitor_id=monitor.id,
        type=incident_type,
        condition="availability",
        status="open",
        started_at=now,
        last_failure_at=now,
        failure_count=monitor.consecutive_failures,
        error_category=outcome.error_category,
        error_message=outcome.error_message,
        last_status_code=outcome.status_code,
    )
    session.add(incident)
    session.flush()
    enqueue_notification(
        session,
        monitor=monitor,
        event_type="monitor_down",
        title=f"[Down] {monitor.name}",
        message=f"{monitor.name} is down: {INCIDENT_LABELS[incident_type]}. {outcome.error_message or ''}".strip(),
        dedupe_key=f"down:{incident.id}",
        incident_id=incident.id,
    )


def _apply_certificate(session: Session, monitor: Monitor, outcome: CheckOutcome) -> None:
    cert = outcome.certificate
    assert cert is not None
    monitor.ssl_checked_at = outcome.checked_at
    monitor.ssl_valid = cert.valid
    monitor.ssl_expires_at = cert.expires_at
    monitor.ssl_issuer = cert.issuer
    monitor.ssl_subject = cert.subject
    monitor.ssl_error = cert.error
    if cert.expires_at is None or not monitor.enabled:
        return
    days_left = (cert.expires_at - outcome.checked_at).total_seconds() / 86400
    app_settings = session.get(ApplicationSettings, 1)
    thresholds = sorted((app_settings.ssl_expiry_thresholds if app_settings else None) or [30, 14, 7, 3])
    crossed = next((t for t in thresholds if days_left <= t), None)
    if crossed is None:
        return
    remaining = max(0, int(days_left))
    enqueue_notification(
        session,
        monitor=monitor,
        event_type="ssl_expiry",
        title=f"[SSL] {monitor.name} certificate expires in {remaining} days",
        message=(
            f"The TLS certificate for {monitor.url} expires on {cert.expires_at:%Y-%m-%d %H:%M} UTC "
            f"({remaining} days left)."
        ),
        dedupe_key=f"ssl:{monitor.id}:{cert.expires_at:%Y%m%d}:{crossed}",
    )


def next_check_time(monitor: Monitor, outcome: CheckOutcome, now: datetime) -> datetime:
    """Next scheduled check. Missed runs are skipped, never replayed in a burst."""
    interval = timedelta(seconds=monitor.interval_seconds)
    if not outcome.success and 0 < monitor.consecutive_failures <= monitor.retries:
        retry = timedelta(seconds=min(get_settings().retry_delay_seconds, monitor.interval_seconds))
        return now + retry
    base = monitor.next_check_at or now
    nxt = base + interval
    if nxt <= now:
        nxt = now + interval
    return nxt


def complete_scheduled_check(session: Session, monitor_id: int, outcome: CheckOutcome) -> None:
    check = record_outcome(session, monitor_id, outcome, manual=False)
    if check is None:
        return
    monitor = session.get(Monitor, monitor_id)
    assert monitor is not None
    now = utcnow()
    monitor.next_check_at = next_check_time(monitor, outcome, now)
    monitor.lease_until = None


def _human_duration(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds}s"
    if seconds < 3600:
        return f"{seconds // 60}m {seconds % 60}s"
    hours, rem = divmod(seconds, 3600)
    return f"{hours}h {rem // 60}m"

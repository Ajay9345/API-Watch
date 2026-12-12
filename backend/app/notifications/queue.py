"""Queueing notification events for delivery by the worker."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Monitor, NotificationChannel, NotificationEvent


def channels_for(session: Session, monitor: Monitor, event_type: str) -> list[NotificationChannel]:
    linked = {c.id for c in monitor.channels}
    channels = session.scalars(select(NotificationChannel).where(NotificationChannel.enabled.is_(True))).all()
    return [c for c in channels if event_type in (c.events or []) and (c.apply_to_all_monitors or c.id in linked)]


def enqueue_notification(
    session: Session,
    *,
    monitor: Monitor,
    event_type: str,
    title: str,
    message: str,
    dedupe_key: str,
    incident_id: int | None = None,
    extra: dict[str, Any] | None = None,
) -> int:
    """Queue one event per matching channel. Duplicates (same channel + key) are ignored."""
    payload: dict[str, Any] = {
        "event": event_type,
        "monitor": {
            "id": monitor.id,
            "name": monitor.name,
            "url": monitor.url,
            "method": monitor.method,
            "status": monitor.status,
        },
        "incident_id": incident_id,
        "status_code": monitor.last_status_code,
        "response_time_ms": monitor.last_response_time_ms,
        "error": monitor.last_error,
        "timestamp": utcnow().isoformat(),
        **(extra or {}),
    }
    count = 0
    for channel in channels_for(session, monitor, event_type):
        stmt = (
            insert(NotificationEvent)
            .values(
                channel_id=channel.id,
                monitor_id=monitor.id,
                incident_id=incident_id,
                event_type=event_type,
                title=title[:300],
                message=message,
                payload=payload,
                dedupe_key=dedupe_key[:200],
                status="pending",
                next_attempt_at=utcnow(),
                created_at=utcnow(),
            )
            .on_conflict_do_nothing(index_elements=["channel_id", "dedupe_key"])
        )
        result = session.execute(stmt)
        count += result.rowcount or 0  # type: ignore[attr-defined]
    return count

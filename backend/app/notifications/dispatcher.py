"""Delivery of queued notification events (runs inside the worker).

* Events are claimed with ``FOR UPDATE SKIP LOCKED`` so several workers never
  send the same event twice.
* Temporary failures are retried with exponential backoff.
* A per-channel rate limit delays (never drops) bursts of events.
* A failure to send never affects monitoring.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from sqlalchemy import func, or_, select

from app.config import get_settings
from app.db import session_scope, utcnow
from app.models import NotificationChannel, NotificationEvent
from app.notifications.providers import Message, NotificationError, send
from app.security.crypto import DecryptionError, decrypt_json
from app.security.redact import sanitize_message

log = logging.getLogger(__name__)

SENDING_LEASE = timedelta(minutes=5)


def _claim(limit: int) -> list[int]:
    now = utcnow()
    settings = get_settings()
    with session_scope() as s:
        events = s.scalars(
            select(NotificationEvent)
            .where(
                or_(NotificationEvent.status == "pending", NotificationEvent.status == "sending"),
                NotificationEvent.next_attempt_at <= now,
            )
            .order_by(NotificationEvent.next_attempt_at)
            .limit(limit)
            .with_for_update(skip_locked=True, of=NotificationEvent)
        ).all()
        claimed: list[int] = []
        batch_counts: dict[int, int] = {}
        for ev in events:
            channel = ev.channel
            if channel is None or not channel.enabled:
                ev.status = "suppressed"
                ev.last_error = "Channel disabled or deleted"
                continue
            recent = (
                s.scalar(
                    select(func.count(NotificationEvent.id)).where(
                        NotificationEvent.channel_id == channel.id,
                        NotificationEvent.status == "sent",
                        NotificationEvent.sent_at >= now - timedelta(minutes=1),
                    )
                )
                or 0
            )
            if recent + batch_counts.get(channel.id, 0) >= settings.notification_rate_limit_per_minute:
                ev.next_attempt_at = now + timedelta(seconds=60)
                continue
            batch_counts[channel.id] = batch_counts.get(channel.id, 0) + 1
            ev.status = "sending"
            ev.next_attempt_at = now + SENDING_LEASE
            claimed.append(ev.id)
        return claimed


async def deliver_event(event_id: int) -> None:
    settings = get_settings()
    with session_scope() as s:
        ev = s.get(NotificationEvent, event_id)
        if ev is None or ev.channel is None:
            return
        channel: NotificationChannel = ev.channel
        msg = Message(event_type=ev.event_type, title=ev.title, text=ev.message, payload=dict(ev.payload or {}))
        channel_type = channel.type
        try:
            config = decrypt_json(channel.config_encrypted, {})
        except DecryptionError:
            ev.status = "failed"
            ev.last_error = "Stored credentials could not be decrypted (check ENCRYPTION_KEY)"
            return

    error: str | None = None
    transient = True
    try:
        await send(channel_type, config, msg)
    except NotificationError as e:
        error, transient = sanitize_message(str(e)), e.transient
    except Exception as e:
        log.exception("Notification provider %s crashed", channel_type)
        error = sanitize_message(f"Unexpected error: {type(e).__name__}")

    with session_scope() as s:
        ev = s.get(NotificationEvent, event_id)
        if ev is None:
            return
        ev.attempts += 1
        if error is None:
            ev.status = "sent"
            ev.sent_at = utcnow()
            ev.last_error = None
        elif transient and ev.attempts < settings.notification_max_attempts:
            ev.status = "pending"
            ev.last_error = error
            ev.next_attempt_at = utcnow() + timedelta(seconds=30 * 2 ** (ev.attempts - 1))
        else:
            ev.status = "failed"
            ev.last_error = error
    if error:
        log.warning("Notification %s delivery failed: %s", event_id, error)


async def dispatch_pending(limit: int = 20) -> int:
    ids = _claim(limit)
    for event_id in ids:
        await deliver_event(event_id)
    return len(ids)

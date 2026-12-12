"""History retention: deletes old check results and notification history.

Configuration, monitors, baselines and active incidents are never deleted.
Resolved incidents are kept (they are small and form the incident history).
"""

from __future__ import annotations

import logging
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import AdminSession, ApplicationSettings, MonitorCheck, NotificationEvent

log = logging.getLogger(__name__)

BATCH = 5000


def run_retention(session: Session, retention_days: int | None = None) -> dict[str, int]:
    if retention_days is None:
        settings = session.get(ApplicationSettings, 1)
        retention_days = settings.retention_days if settings else 90
    cutoff = utcnow() - timedelta(days=retention_days)
    deleted_checks = 0
    while True:
        ids = select(MonitorCheck.id).where(MonitorCheck.checked_at < cutoff).limit(BATCH).scalar_subquery()
        n = session.execute(delete(MonitorCheck).where(MonitorCheck.id.in_(ids))).rowcount or 0  # type: ignore[attr-defined]
        session.commit()
        deleted_checks += n
        if n < BATCH:
            break
    deleted_events = (
        session.execute(
            delete(NotificationEvent).where(
                NotificationEvent.created_at < cutoff, NotificationEvent.status.in_(("sent", "failed", "suppressed"))
            )
        ).rowcount  # type: ignore[attr-defined]
        or 0
    )
    expired_sessions = session.execute(delete(AdminSession).where(AdminSession.expires_at < utcnow())).rowcount or 0  # type: ignore[attr-defined]
    session.commit()
    result = {"checks": deleted_checks, "notifications": deleted_events, "sessions": expired_sessions}
    if deleted_checks or deleted_events:
        log.info("Retention cleanup removed %s", result)
    return result

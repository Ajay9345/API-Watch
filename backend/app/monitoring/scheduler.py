"""Database-driven scheduling.

Due monitors are claimed in a short transaction using
``SELECT ... FOR UPDATE SKIP LOCKED`` and given a lease. While the lease is
valid no other worker picks the monitor up; if a worker dies mid-check the
lease expires and the monitor is checked again. Only as many monitors as
there are free concurrency slots are claimed, so after downtime overdue
monitors are worked through gradually instead of in an unbounded burst.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import or_, select

from app.config import get_settings
from app.db import session_scope, utcnow
from app.models import Monitor
from app.monitoring.checker import CheckOutcome, MonitorSpec
from app.monitoring.engine import complete_scheduled_check, spec_from_monitor, ssl_due
from app.security.crypto import DecryptionError

log = logging.getLogger(__name__)


@dataclass
class ClaimedWork:
    spec: MonitorSpec | None
    monitor_id: int
    error: str | None = None


def claim_due_monitors(limit: int) -> list[ClaimedWork]:
    if limit <= 0:
        return []
    settings = get_settings()
    now = utcnow()
    work: list[ClaimedWork] = []
    with session_scope() as s:
        monitors = s.scalars(
            select(Monitor)
            .where(
                Monitor.enabled.is_(True),
                Monitor.next_check_at.is_not(None),
                Monitor.next_check_at <= now,
                or_(Monitor.lease_until.is_(None), Monitor.lease_until < now),
            )
            .order_by(Monitor.next_check_at)
            .limit(limit)
            .with_for_update(skip_locked=True, of=Monitor)
        ).all()
        for m in monitors:
            lease = max(settings.worker_lease_seconds, int(m.timeout_seconds * 2 + 30))
            m.lease_until = now + timedelta(seconds=lease)
            try:
                work.append(ClaimedWork(spec=spec_from_monitor(m, ssl_due=ssl_due(m, now)), monitor_id=m.id))
            except DecryptionError as e:
                work.append(ClaimedWork(spec=None, monitor_id=m.id, error=str(e)))
    return work


def persist_outcome(monitor_id: int, outcome: CheckOutcome) -> None:
    with session_scope() as s:
        complete_scheduled_check(s, monitor_id, outcome)

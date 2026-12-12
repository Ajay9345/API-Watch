"""Monitor management, manual checks and per-monitor history."""

from __future__ import annotations

import asyncio
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import Select, String, cast, delete, func, or_, select
from sqlalchemy.orm import Session

from app.api.serializers import monitor_headers, monitor_out
from app.audit import audit
from app.auth import Principal, require_auth
from app.db import get_db, utcnow
from app.errors import APIError
from app.models import Monitor, MonitorCheck, NotificationChannel, ResponseBaseline
from app.monitoring.checker import run_check
from app.monitoring.engine import record_outcome, spec_from_monitor
from app.schemas import (
    CheckOut,
    MonitorCreate,
    MonitorOut,
    MonitorUpdate,
    Page,
    ResponseTimePoint,
    UptimeStats,
)
from app.security.crypto import encrypt_json, encrypt_str
from app.security.redact import MASK
from app.stats import PERIODS, failure_distribution, response_time_series, uptime_by_monitor, uptime_stats

router = APIRouter(prefix="/api/monitors", tags=["monitors"])

Period = Literal["24h", "7d", "30d", "90d"]
SORTS = {
    "name": Monitor.name,
    "status": Monitor.status,
    "last_checked_at": Monitor.last_checked_at,
    "created_at": Monitor.created_at,
    "response_time": Monitor.last_response_time_ms,
}


def get_monitor_or_404(db: Session, monitor_id: int) -> Monitor:
    monitor = db.get(Monitor, monitor_id)
    if monitor is None:
        raise APIError(404, "Monitor not found")
    return monitor


def _channels(db: Session, ids: list[int]) -> list[NotificationChannel]:
    if not ids:
        return []
    channels = list(db.scalars(select(NotificationChannel).where(NotificationChannel.id.in_(ids))).all())
    if len(channels) != len(set(ids)):
        raise APIError(422, "One or more notification channels do not exist")
    return channels


def _apply(db: Session, monitor: Monitor, data: MonitorCreate | MonitorUpdate, *, existing: bool) -> None:
    old_headers = {h["name"].lower(): h["value"] for h in monitor_headers(monitor)} if existing else {}
    headers = []
    for h in data.headers:
        value = h.value
        if value == MASK:
            if h.name.lower() not in old_headers:
                raise APIError(422, f"Enter a value for header {h.name}")
            value = old_headers[h.name.lower()]
        headers.append({"name": h.name, "value": value})

    monitor.name = data.name
    monitor.url = data.url
    monitor.method = data.method
    monitor.interval_seconds = data.interval_seconds
    monitor.timeout_seconds = data.timeout_seconds
    monitor.retries = data.retries
    monitor.expected_status_codes = data.expected_status_codes
    monitor.follow_redirects = data.follow_redirects
    monitor.verify_tls = data.verify_tls
    monitor.headers_encrypted = encrypt_json(headers) if headers else None
    monitor.body_encrypted = encrypt_str(data.body) if data.body is not None else None
    monitor.body_content_type = data.body_content_type
    monitor.auth_type = data.auth_type
    monitor.auth_username = data.auth_username if data.auth_type == "basic" else None
    if data.auth_type == "none":
        monitor.auth_secret_encrypted = None
    elif data.auth_secret is not None:
        monitor.auth_secret_encrypted = encrypt_str(data.auth_secret) if data.auth_secret else None
    if data.auth_type == "bearer" and not monitor.auth_secret_encrypted:
        raise APIError(422, "Bearer authentication requires a token")
    monitor.keyword = data.keyword
    monitor.keyword_mode = data.keyword_mode
    monitor.degraded_threshold_ms = data.degraded_threshold_ms
    monitor.change_detection_enabled = data.change_detection_enabled
    monitor.change_json_paths = data.change_json_paths
    monitor.change_ignore_fields = data.change_ignore_fields
    monitor.ssl_check_enabled = data.ssl_check_enabled
    monitor.tags = data.tags
    monitor.channels = _channels(db, data.notification_channel_ids)


@router.get("", response_model=Page[MonitorOut])
def list_monitors(
    q: str | None = Query(None, max_length=200, description="Search name, URL or tag"),
    status: str | None = Query(None, pattern="^(pending|up|down|degraded|paused)$"),
    tag: str | None = Query(None, max_length=40),
    sort: str = Query("name", pattern="^(name|status|last_checked_at|created_at|response_time)$"),
    order: Literal["asc", "desc"] = "asc",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: Principal = Depends(require_auth),
) -> Page[MonitorOut]:
    stmt: Select[tuple[Monitor]] = select(Monitor)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Monitor.name).like(like),
                func.lower(Monitor.url).like(like),
                func.lower(cast(Monitor.tags, String)).like(like),
            )
        )
    if status:
        stmt = stmt.where(Monitor.status == status)
    if tag:
        stmt = stmt.where(func.lower(cast(Monitor.tags, String)).like(f'%"{tag.lower()}"%'))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    col = SORTS[sort]
    stmt = stmt.order_by(col.desc().nulls_last() if order == "desc" else col.asc().nulls_last(), Monitor.id)
    monitors = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    uptimes = uptime_by_monitor(db, [m.id for m in monitors])
    return Page(
        items=[monitor_out(m, uptimes.get(m.id)) for m in monitors], total=total, page=page, page_size=page_size
    )


@router.get("/tags", response_model=list[str])
def list_tags(db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> list[str]:
    tags: set[str] = set()
    for row in db.scalars(select(Monitor.tags)).all():
        tags.update(row or [])
    return sorted(tags)


@router.post("", response_model=MonitorOut, status_code=201)
def create_monitor(
    data: MonitorCreate, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> MonitorOut:
    monitor = Monitor()
    _apply(db, monitor, data, existing=False)
    monitor.enabled = data.enabled
    monitor.status = "pending" if data.enabled else "paused"
    monitor.next_check_at = utcnow() if data.enabled else None
    db.add(monitor)
    db.flush()
    audit(db, principal, "monitor.create", "monitor", monitor.id, name=monitor.name)
    db.commit()
    return monitor_out(monitor)


@router.get("/{monitor_id}", response_model=MonitorOut)
def get_monitor(monitor_id: int, db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> MonitorOut:
    monitor = get_monitor_or_404(db, monitor_id)
    return monitor_out(monitor, uptime_by_monitor(db, [monitor.id]).get(monitor.id))


@router.put("/{monitor_id}", response_model=MonitorOut)
def update_monitor(
    monitor_id: int, data: MonitorUpdate, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> MonitorOut:
    monitor = db.get(Monitor, monitor_id, with_for_update=True)
    if monitor is None:
        raise APIError(404, "Monitor not found")
    before = (monitor.url, monitor.method, monitor.change_json_paths, monitor.change_ignore_fields)
    old_body = monitor.body_encrypted
    old_interval = monitor.interval_seconds
    _apply(db, monitor, data, existing=True)
    after = (monitor.url, monitor.method, monitor.change_json_paths, monitor.change_ignore_fields)
    if before != after or (old_body is None) != (monitor.body_encrypted is None) or not data.change_detection_enabled:
        # The comparison target changed; a new baseline is captured on the next check.
        db.execute(delete(ResponseBaseline).where(ResponseBaseline.monitor_id == monitor.id))
        monitor.content_changed = False
    if before[0] != after[0]:
        monitor.ssl_checked_at = None
    if monitor.enabled and old_interval != monitor.interval_seconds:
        soonest = utcnow() + timedelta(seconds=monitor.interval_seconds)
        if monitor.next_check_at is None or monitor.next_check_at > soonest:
            monitor.next_check_at = soonest
    audit(db, principal, "monitor.update", "monitor", monitor.id, name=monitor.name)
    db.commit()
    db.refresh(monitor)
    return monitor_out(monitor, uptime_by_monitor(db, [monitor.id]).get(monitor.id))


@router.delete("/{monitor_id}", status_code=204)
def delete_monitor(
    monitor_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> Response:
    monitor = get_monitor_or_404(db, monitor_id)
    audit(db, principal, "monitor.delete", "monitor", monitor.id, name=monitor.name)
    db.delete(monitor)
    db.commit()
    return Response(status_code=204)


@router.post("/{monitor_id}/pause", response_model=MonitorOut)
def pause_monitor(
    monitor_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> MonitorOut:
    monitor = db.get(Monitor, monitor_id, with_for_update=True)
    if monitor is None:
        raise APIError(404, "Monitor not found")
    monitor.enabled = False
    monitor.status = "paused"
    monitor.next_check_at = None
    monitor.lease_until = None
    audit(db, principal, "monitor.pause", "monitor", monitor.id)
    db.commit()
    return monitor_out(monitor)


@router.post("/{monitor_id}/resume", response_model=MonitorOut)
def resume_monitor(
    monitor_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> MonitorOut:
    monitor = db.get(Monitor, monitor_id, with_for_update=True)
    if monitor is None:
        raise APIError(404, "Monitor not found")
    if not monitor.enabled:
        monitor.enabled = True
        monitor.status = "pending"
        monitor.consecutive_failures = 0
        monitor.consecutive_successes = 0
        monitor.next_check_at = utcnow()
        audit(db, principal, "monitor.resume", "monitor", monitor.id)
        db.commit()
    return monitor_out(monitor)


@router.post("/{monitor_id}/check", response_model=CheckOut)
def manual_check(
    monitor_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> CheckOut:
    """Run a check now. The schedule (next check time) is not changed."""
    monitor = get_monitor_or_404(db, monitor_id)
    spec = spec_from_monitor(monitor, ssl_due=True)
    db.rollback()  # release the snapshot before doing network I/O
    outcome = asyncio.run(run_check(spec))
    check = record_outcome(db, monitor_id, outcome, manual=True)
    if check is None:
        raise APIError(404, "Monitor was deleted")
    db.commit()
    return CheckOut.model_validate(check)


@router.post("/{monitor_id}/baseline/reset", response_model=MonitorOut)
def reset_baseline(
    monitor_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> MonitorOut:
    """Forget the stored baseline; the next successful check becomes the new baseline."""
    from app.monitoring.engine import active_incident, resolve_incident

    monitor = db.get(Monitor, monitor_id, with_for_update=True)
    if monitor is None:
        raise APIError(404, "Monitor not found")
    db.execute(delete(ResponseBaseline).where(ResponseBaseline.monitor_id == monitor.id))
    incident = active_incident(db, monitor.id, "content")
    if incident is not None:
        resolve_incident(incident, utcnow(), "baseline_reset")
    monitor.content_changed = False
    if monitor.status == "degraded" and not monitor.slow:
        monitor.status = "up"
    audit(db, principal, "monitor.baseline_reset", "monitor", monitor.id)
    db.commit()
    db.refresh(monitor)
    return monitor_out(monitor)


@router.get("/{monitor_id}/checks", response_model=Page[CheckOut])
def list_checks(
    monitor_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    success: bool | None = None,
    db: Session = Depends(get_db),
    _: Principal = Depends(require_auth),
) -> Page[CheckOut]:
    get_monitor_or_404(db, monitor_id)
    stmt = select(MonitorCheck).where(MonitorCheck.monitor_id == monitor_id)
    if success is not None:
        stmt = stmt.where(MonitorCheck.success.is_(success))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(MonitorCheck.checked_at.desc(), MonitorCheck.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return Page(items=[CheckOut.model_validate(r) for r in rows], total=total, page=page, page_size=page_size)


@router.get("/{monitor_id}/uptime", response_model=list[UptimeStats])
def monitor_uptime(
    monitor_id: int, db: Session = Depends(get_db), _: Principal = Depends(require_auth)
) -> list[UptimeStats]:
    get_monitor_or_404(db, monitor_id)
    return [uptime_stats(db, p, monitor_id) for p in PERIODS]


@router.get("/{monitor_id}/response-times", response_model=list[ResponseTimePoint])
def monitor_response_times(
    monitor_id: int,
    period: Period = "24h",
    db: Session = Depends(get_db),
    _: Principal = Depends(require_auth),
) -> list[ResponseTimePoint]:
    get_monitor_or_404(db, monitor_id)
    return response_time_series(db, period, monitor_id)


@router.get("/{monitor_id}/failures")
def monitor_failures(
    monitor_id: int, period: Period = "7d", db: Session = Depends(get_db), _: Principal = Depends(require_auth)
) -> list[dict[str, object]]:
    get_monitor_or_404(db, monitor_id)
    return failure_distribution(db, period, monitor_id)

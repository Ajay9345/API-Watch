"""Uptime and response-time aggregation, computed in PostgreSQL.

Uptime = successful checks / all recorded checks in the period, x 100.
Every recorded check counts (scheduled, retries and manual checks). Periods
without checks - before a monitor existed, or while it was paused - are not
counted at all, so pausing a monitor neither raises nor lowers its uptime.
"Degraded" checks (slow or changed content) are successful checks.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import Interval, cast, func, literal, select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import MonitorCheck
from app.schemas import ResponseTimePoint, UptimeStats

PERIODS: dict[str, tuple[timedelta, int]] = {
    "24h": (timedelta(hours=24), 900),
    "7d": (timedelta(days=7), 7200),
    "30d": (timedelta(days=30), 21600),
    "90d": (timedelta(days=90), 86400),
}

EPOCH = datetime(2000, 1, 1, tzinfo=UTC)


def period_start(period: str) -> datetime:
    return utcnow() - PERIODS[period][0]


def _pct(ok: int, total: int) -> float | None:
    return round(ok * 100.0 / total, 3) if total else None


def uptime_stats(db: Session, period: str, monitor_id: int | None = None) -> UptimeStats:
    since = period_start(period)
    q = select(
        func.count(MonitorCheck.id),
        func.count(MonitorCheck.id).filter(MonitorCheck.success.is_(True)),
        func.avg(MonitorCheck.response_time_ms),
        func.min(MonitorCheck.response_time_ms),
        func.max(MonitorCheck.response_time_ms),
    ).where(MonitorCheck.checked_at >= since)
    if monitor_id is not None:
        q = q.where(MonitorCheck.monitor_id == monitor_id)
    total, ok, avg, mn, mx = db.execute(q).one()
    return UptimeStats(
        period=period,
        uptime_percentage=_pct(ok, total),
        total_checks=total,
        successful_checks=ok,
        failed_checks=total - ok,
        avg_response_time_ms=round(float(avg), 1) if avg is not None else None,
        min_response_time_ms=mn,
        max_response_time_ms=mx,
    )


def uptime_by_monitor(db: Session, monitor_ids: list[int], period: str = "24h") -> dict[int, float | None]:
    if not monitor_ids:
        return {}
    rows = db.execute(
        select(
            MonitorCheck.monitor_id,
            func.count(MonitorCheck.id),
            func.count(MonitorCheck.id).filter(MonitorCheck.success.is_(True)),
        )
        .where(MonitorCheck.monitor_id.in_(monitor_ids), MonitorCheck.checked_at >= period_start(period))
        .group_by(MonitorCheck.monitor_id)
    ).all()
    return {mid: _pct(ok, total) for mid, total, ok in rows}


def monitor_breakdown(db: Session, period: str) -> list[dict[str, Any]]:
    rows = db.execute(
        select(
            MonitorCheck.monitor_id,
            func.count(MonitorCheck.id),
            func.count(MonitorCheck.id).filter(MonitorCheck.success.is_(True)),
            func.avg(MonitorCheck.response_time_ms),
            func.min(MonitorCheck.response_time_ms),
            func.max(MonitorCheck.response_time_ms),
            func.percentile_cont(0.95).within_group(MonitorCheck.response_time_ms),
        )
        .where(MonitorCheck.checked_at >= period_start(period))
        .group_by(MonitorCheck.monitor_id)
    ).all()
    return [
        {
            "monitor_id": mid,
            "total_checks": total,
            "successful_checks": ok,
            "failed_checks": total - ok,
            "uptime_percentage": _pct(ok, total),
            "avg_response_time_ms": round(float(avg), 1) if avg is not None else None,
            "min_response_time_ms": mn,
            "max_response_time_ms": mx,
            "p95_response_time_ms": round(float(p95), 1) if p95 is not None else None,
        }
        for mid, total, ok, avg, mn, mx, p95 in rows
    ]


def failure_distribution(db: Session, period: str, monitor_id: int | None = None) -> list[dict[str, Any]]:
    q = (
        select(MonitorCheck.error_category, func.count(MonitorCheck.id))
        .where(MonitorCheck.checked_at >= period_start(period), MonitorCheck.success.is_(False))
        .group_by(MonitorCheck.error_category)
        .order_by(func.count(MonitorCheck.id).desc())
    )
    if monitor_id is not None:
        q = q.where(MonitorCheck.monitor_id == monitor_id)
    return [{"category": cat or "unexpected", "count": n} for cat, n in db.execute(q).all()]


def response_time_series(
    db: Session, period: str, monitor_id: int | None = None, bucket_seconds: int | None = None
) -> list[ResponseTimePoint]:
    since = period_start(period)
    bucket_seconds = bucket_seconds or PERIODS[period][1]
    bucket = func.date_bin(cast(literal(f"{bucket_seconds} seconds"), Interval), MonitorCheck.checked_at, EPOCH)
    q = (
        select(
            bucket.label("bucket"),
            func.avg(MonitorCheck.response_time_ms).filter(MonitorCheck.success.is_(True)),
            func.min(MonitorCheck.response_time_ms).filter(MonitorCheck.success.is_(True)),
            func.max(MonitorCheck.response_time_ms).filter(MonitorCheck.success.is_(True)),
            func.count(MonitorCheck.id),
            func.count(MonitorCheck.id).filter(MonitorCheck.success.is_(False)),
        )
        .where(MonitorCheck.checked_at >= since)
        .group_by("bucket")
        .order_by("bucket")
    )
    if monitor_id is not None:
        q = q.where(MonitorCheck.monitor_id == monitor_id)
    return [
        ResponseTimePoint(
            timestamp=ts,
            avg_ms=round(float(avg), 1) if avg is not None else None,
            min_ms=mn,
            max_ms=mx,
            checks=n,
            failures=fails,
            uptime_percentage=_pct(n - fails, n),
        )
        for ts, avg, mn, mx, n, fails in db.execute(q).all()
    ]

"""Health, readiness, settings, onboarding, overview and analytics."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import __version__
from app.api.serializers import incident_out
from app.audit import audit
from app.auth import Principal, require_auth
from app.config import ALLOWED_INTERVALS, get_settings
from app.db import get_db
from app.models import ApplicationSettings, AuditEvent, Incident, Monitor, MonitorCheck
from app.schemas import RecentCheckOut, SettingsOut, SettingsUpdate
from app.security.crypto import key_source
from app.stats import failure_distribution, monitor_breakdown, response_time_series, uptime_stats

router = APIRouter(tags=["system"])

Period = Literal["24h", "7d", "30d", "90d"]


def app_settings(db: Session) -> ApplicationSettings:
    row = db.get(ApplicationSettings, 1)
    if row is None:
        row = ApplicationSettings(id=1)
        db.add(row)
        db.commit()
    return row


@router.get("/api/health")
def health() -> dict[str, str]:
    """Liveness: the API process is running."""
    return {"status": "ok", "version": __version__}


@router.get("/api/ready")
def ready(db: Session = Depends(get_db)) -> JSONResponse:
    """Readiness: the database is reachable and migrated."""
    try:
        db.execute(text("SELECT 1"))
        revision = db.execute(text("SELECT version_num FROM alembic_version")).scalar()
    except Exception:  # noqa: BLE001
        return JSONResponse({"status": "unavailable", "database": "unreachable"}, status_code=503)
    row = db.get(ApplicationSettings, 1)
    return JSONResponse(
        {
            "status": "ready",
            "database": "ok",
            "migration": revision,
            "worker_heartbeat_at": row.worker_heartbeat_at.isoformat() if row and row.worker_heartbeat_at else None,
        }
    )


def _settings_out(db: Session) -> SettingsOut:
    s = get_settings()
    row = app_settings(db)
    return SettingsOut(
        version=__version__,
        onboarding_completed=row.onboarding_completed,
        retention_days=row.retention_days,
        default_interval_seconds=row.default_interval_seconds,
        default_timeout_seconds=row.default_timeout_seconds,
        default_retries=row.default_retries,
        ssl_expiry_thresholds=sorted(row.ssl_expiry_thresholds or [], reverse=True),
        allowed_intervals=[i for i in ALLOWED_INTERVALS if i >= s.min_interval_seconds],
        min_interval_seconds=s.min_interval_seconds,
        max_timeout_seconds=s.max_timeout_seconds,
        auth_enabled=s.auth_enabled,
        allow_private_networks=s.allow_private_networks,
        allowed_private_cidrs=[str(n) for n in s.private_network_allowlist],
        encryption_key_source=key_source(),
        worker_heartbeat_at=row.worker_heartbeat_at,
        worker_max_concurrency=s.worker_max_concurrency,
        worker_poll_interval=s.worker_poll_interval,
        environment=s.environment,
        database="PostgreSQL " + str(db.execute(text("SHOW server_version")).scalar() or ""),
    )


@router.get("/api/settings", response_model=SettingsOut)
def get_app_settings(db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> SettingsOut:
    return _settings_out(db)


@router.put("/api/settings", response_model=SettingsOut)
def update_settings(
    data: SettingsUpdate, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> SettingsOut:
    row = app_settings(db)
    row.retention_days = data.retention_days
    row.default_interval_seconds = data.default_interval_seconds
    row.default_timeout_seconds = min(data.default_timeout_seconds, get_settings().max_timeout_seconds)
    row.default_retries = data.default_retries
    row.ssl_expiry_thresholds = data.ssl_expiry_thresholds
    audit(db, principal, "settings.update", details_changed=list(data.model_fields_set))
    db.commit()
    return _settings_out(db)


@router.post("/api/setup/complete", response_model=SettingsOut)
def complete_onboarding(db: Session = Depends(get_db), principal: Principal = Depends(require_auth)) -> SettingsOut:
    row = app_settings(db)
    row.onboarding_completed = True
    audit(db, principal, "onboarding.complete")
    db.commit()
    return _settings_out(db)


@router.get("/api/overview")
def overview(db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> dict[str, Any]:
    counts: dict[str, int] = {
        status: n for status, n in db.execute(select(Monitor.status, func.count(Monitor.id)).group_by(Monitor.status))
    }
    total = sum(counts.values())
    active = db.scalars(
        select(Incident).where(Incident.status != "resolved").order_by(Incident.started_at.desc()).limit(10)
    ).all()
    active_count = db.scalar(select(func.count(Incident.id)).where(Incident.status != "resolved")) or 0
    recent = db.execute(
        select(MonitorCheck, Monitor.name)
        .join(Monitor, Monitor.id == MonitorCheck.monitor_id)
        .order_by(MonitorCheck.checked_at.desc(), MonitorCheck.id.desc())
        .limit(15)
    ).all()
    row = app_settings(db)
    return {
        "monitors": {
            "total": total,
            "up": counts.get("up", 0),
            "down": counts.get("down", 0),
            "degraded": counts.get("degraded", 0),
            "paused": counts.get("paused", 0),
            "pending": counts.get("pending", 0),
        },
        "uptime_24h": uptime_stats(db, "24h"),
        "uptime_7d": uptime_stats(db, "7d"),
        "active_incidents": active_count,
        "incidents": [incident_out(i) for i in active],
        "recent_checks": [
            RecentCheckOut.model_validate({**_check_dict(c), "monitor_name": name}) for c, name in recent
        ],
        "response_times_24h": response_time_series(db, "24h", bucket_seconds=1800),
        "uptime_series_7d": response_time_series(db, "7d", bucket_seconds=86400),
        "worker_heartbeat_at": row.worker_heartbeat_at,
        "onboarding_completed": row.onboarding_completed,
    }


def _check_dict(c: MonitorCheck) -> dict[str, Any]:
    return {k: getattr(c, k) for k in RecentCheckOut.model_fields if k != "monitor_name"}


@router.get("/api/analytics")
def analytics(
    period: Period = "7d", db: Session = Depends(get_db), _: Principal = Depends(require_auth)
) -> dict[str, Any]:
    monitors = {m.id: m for m in db.scalars(select(Monitor)).all()}
    breakdown = []
    for row in monitor_breakdown(db, period):
        m = monitors.get(row["monitor_id"])
        if m is not None:
            breakdown.append({**row, "name": m.name, "url": m.url, "status": m.status})
    breakdown.sort(key=lambda r: r["name"].lower())
    incidents_in_period = db.scalar(
        select(func.count(Incident.id)).where(Incident.started_at >= func.now() - _interval(period))
    )
    return {
        "period": period,
        "summary": uptime_stats(db, period),
        "series": response_time_series(db, period),
        "failures": failure_distribution(db, period),
        "monitors": breakdown,
        "incidents": incidents_in_period or 0,
    }


def _interval(period: str) -> Any:
    from sqlalchemy import Interval, cast, literal

    from app.stats import PERIODS

    return cast(literal(f"{int(PERIODS[period][0].total_seconds())} seconds"), Interval)


@router.get("/api/audit")
def audit_log(db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> list[dict[str, Any]]:
    rows = db.scalars(select(AuditEvent).order_by(AuditEvent.id.desc()).limit(100)).all()
    return [
        {
            "id": r.id,
            "created_at": r.created_at,
            "actor": r.actor,
            "action": r.action,
            "target_type": r.target_type,
            "target_id": r.target_id,
            "details": r.details,
        }
        for r in rows
    ]

"""Incident listing, details, acknowledgement and manual resolution."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import event_out, incident_out
from app.audit import audit
from app.auth import Principal, require_auth
from app.db import get_db, utcnow
from app.errors import APIError
from app.models import Incident, MonitorCheck, NotificationEvent
from app.monitoring.engine import resolve_incident
from app.schemas import CheckOut, IncidentOut, Page

router = APIRouter(prefix="/api/incidents", tags=["incidents"])


def _get(db: Session, incident_id: int, lock: bool = False) -> Incident:
    incident = db.get(Incident, incident_id, with_for_update={"of": Incident} if lock else None)
    if incident is None:
        raise APIError(404, "Incident not found")
    return incident


@router.get("", response_model=Page[IncidentOut])
def list_incidents(
    status: str | None = Query(None, pattern="^(open|acknowledged|resolved|active)$"),
    monitor_id: int | None = None,
    type: str | None = Query(None, max_length=30),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    _: Principal = Depends(require_auth),
) -> Page[IncidentOut]:
    stmt = select(Incident)
    if status == "active":
        stmt = stmt.where(Incident.status != "resolved")
    elif status:
        stmt = stmt.where(Incident.status == status)
    if monitor_id is not None:
        stmt = stmt.where(Incident.monitor_id == monitor_id)
    if type:
        stmt = stmt.where(Incident.type == type)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Incident.started_at.desc(), Incident.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return Page(items=[incident_out(i) for i in rows], total=total, page=page, page_size=page_size)


@router.get("/{incident_id}")
def get_incident(
    incident_id: int, db: Session = Depends(get_db), _: Principal = Depends(require_auth)
) -> dict[str, Any]:
    incident = _get(db, incident_id)
    end = incident.resolved_at or utcnow()
    checks = db.scalars(
        select(MonitorCheck)
        .where(
            MonitorCheck.monitor_id == incident.monitor_id,
            MonitorCheck.checked_at >= incident.started_at,
            MonitorCheck.checked_at <= end,
        )
        .order_by(MonitorCheck.checked_at.desc())
        .limit(50)
    ).all()
    notifications = db.scalars(
        select(NotificationEvent).where(NotificationEvent.incident_id == incident.id).order_by(NotificationEvent.id)
    ).all()
    return {
        "incident": incident_out(incident),
        "checks": [CheckOut.model_validate(c) for c in checks],
        "notifications": [event_out(n) for n in notifications],
    }


@router.post("/{incident_id}/acknowledge", response_model=IncidentOut)
def acknowledge(
    incident_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> IncidentOut:
    incident = _get(db, incident_id, lock=True)
    if incident.status == "resolved":
        raise APIError(409, "Resolved incidents cannot be acknowledged")
    if incident.status == "open":
        incident.status = "acknowledged"
        incident.acknowledged_at = utcnow()
        audit(db, principal, "incident.acknowledge", "incident", incident.id)
        db.commit()
    return incident_out(incident)


@router.post("/{incident_id}/resolve", response_model=IncidentOut)
def resolve(
    incident_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> IncidentOut:
    """Manually resolve. If the endpoint is still failing a new incident opens on the next confirmed failure."""
    incident = _get(db, incident_id, lock=True)
    if incident.status != "resolved":
        resolve_incident(incident, utcnow(), "manual")
        if incident.condition == "availability":
            monitor = incident.monitor
            monitor.consecutive_failures = 0
        audit(db, principal, "incident.resolve", "incident", incident.id)
        db.commit()
    return incident_out(incident)

"""Audit trail of administrative actions (never includes secret values)."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.auth import Principal
from app.models import AuditEvent


def audit(
    db: Session,
    principal: Principal | str,
    action: str,
    target_type: str | None = None,
    target_id: int | None = None,
    **details: Any,
) -> None:
    actor = principal if isinstance(principal, str) else principal.username
    db.add(AuditEvent(actor=actor, action=action, target_type=target_type, target_id=target_id, details=details))

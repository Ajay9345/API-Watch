"""Notification channel management, test sends and delivery history."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import channel_out, event_out
from app.audit import audit
from app.auth import Principal, require_auth
from app.db import get_db, utcnow
from app.errors import APIError
from app.models import NotificationChannel, NotificationEvent
from app.notifications.providers import CONFIG_MODELS, SECRET_FIELDS, Message, NotificationError, send
from app.schemas import ChannelCreate, ChannelOut, ChannelUpdate, NotificationEventOut, Page
from app.security.crypto import DecryptionError, decrypt_json, encrypt_json
from app.security.redact import sanitize_message

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


def _validate_config(channel_type: str, config: dict[str, Any]) -> dict[str, Any]:
    try:
        model = CONFIG_MODELS[channel_type].model_validate(config)
    except ValidationError as e:
        err = e.errors()[0]
        field = ".".join(str(p) for p in err.get("loc", []))
        msg = str(err.get("msg", "invalid")).removeprefix("Value error, ")
        raise APIError(422, f"{field}: {msg}" if field else msg) from None
    return model.model_dump(mode="json")


def _get(db: Session, channel_id: int) -> NotificationChannel:
    channel = db.get(NotificationChannel, channel_id)
    if channel is None:
        raise APIError(404, "Notification channel not found")
    return channel


@router.get("", response_model=list[ChannelOut])
def list_channels(db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> list[ChannelOut]:
    return [channel_out(c) for c in db.scalars(select(NotificationChannel).order_by(NotificationChannel.name)).all()]


@router.post("", response_model=ChannelOut, status_code=201)
def create_channel(
    data: ChannelCreate, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> ChannelOut:
    config = _validate_config(data.type, data.config)
    channel = NotificationChannel(
        name=data.name.strip(),
        type=data.type,
        enabled=data.enabled,
        config_encrypted=encrypt_json(config),
        events=list(dict.fromkeys(data.events)),
        apply_to_all_monitors=data.apply_to_all_monitors,
    )
    db.add(channel)
    db.flush()
    audit(db, principal, "notification.create", "notification_channel", channel.id, type=data.type)
    db.commit()
    return channel_out(channel)


@router.get("/events", response_model=Page[NotificationEventOut])
def list_events(
    channel_id: int | None = None,
    status: str | None = Query(None, pattern="^(pending|sending|sent|failed|suppressed)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    _: Principal = Depends(require_auth),
) -> Page[NotificationEventOut]:
    stmt = select(NotificationEvent)
    if channel_id is not None:
        stmt = stmt.where(NotificationEvent.channel_id == channel_id)
    if status:
        stmt = stmt.where(NotificationEvent.status == status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(NotificationEvent.created_at.desc(), NotificationEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return Page(items=[event_out(e) for e in rows], total=total, page=page, page_size=page_size)


@router.get("/{channel_id}", response_model=ChannelOut)
def get_channel(channel_id: int, db: Session = Depends(get_db), _: Principal = Depends(require_auth)) -> ChannelOut:
    return channel_out(_get(db, channel_id))


@router.put("/{channel_id}", response_model=ChannelOut)
def update_channel(
    channel_id: int, data: ChannelUpdate, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> ChannelOut:
    channel = _get(db, channel_id)
    try:
        current = decrypt_json(channel.config_encrypted, {})
    except DecryptionError:
        current = {}
    merged = dict(data.config)
    for key in SECRET_FIELDS.get(channel.type, ()):
        if merged.get(key) in (None, "") and key in current:
            merged[key] = current[key]
    config = _validate_config(channel.type, merged)
    channel.name = data.name.strip()
    channel.enabled = data.enabled
    channel.config_encrypted = encrypt_json(config)
    channel.events = list(dict.fromkeys(data.events))
    channel.apply_to_all_monitors = data.apply_to_all_monitors
    audit(db, principal, "notification.update", "notification_channel", channel.id)
    db.commit()
    db.refresh(channel)
    return channel_out(channel)


@router.delete("/{channel_id}", status_code=204)
def delete_channel(
    channel_id: int, db: Session = Depends(get_db), principal: Principal = Depends(require_auth)
) -> Response:
    channel = _get(db, channel_id)
    audit(db, principal, "notification.delete", "notification_channel", channel.id)
    db.delete(channel)
    db.commit()
    return Response(status_code=204)


@router.post("/{channel_id}/test")
async def test_channel(channel_id: int, principal: Principal = Depends(require_auth)) -> dict[str, Any]:
    """Send a test message immediately and record the result in the history."""
    from app.db import session_scope

    with session_scope() as db:
        channel = _get(db, channel_id)
        try:
            config = decrypt_json(channel.config_encrypted, {})
        except DecryptionError:
            raise APIError(409, "Stored credentials cannot be decrypted; re-enter them") from None
        channel_type, name = channel.type, channel.name
    msg = Message(
        event_type="test",
        title="APIWatch test notification",
        text=f"This is a test message from APIWatch for the channel {name!r}. If you can read it, delivery works.",
        payload={"event": "test", "timestamp": utcnow().isoformat()},
    )
    error: str | None = None
    try:
        await send(channel_type, config, msg)
    except NotificationError as e:
        error = sanitize_message(str(e))
    except Exception as e:  # noqa: BLE001
        error = sanitize_message(f"Unexpected error: {type(e).__name__}")
    now = utcnow()
    with session_scope() as db:
        db.add(
            NotificationEvent(
                channel_id=channel_id,
                event_type="test",
                title=msg.title,
                message=msg.text,
                payload=msg.payload,
                dedupe_key=f"test:{now.timestamp()}",
                status="failed" if error else "sent",
                attempts=1,
                last_error=error,
                created_at=now,
                next_attempt_at=now,
                sent_at=None if error else now,
            )
        )
        audit(db, principal, "notification.test", "notification_channel", channel_id, success=error is None)
    return {"success": error is None, "error": error}

"""Notification providers. Each provider validates its config and sends messages.

Secrets (passwords, tokens, webhook URLs) are declared per provider so they
can be encrypted at rest and masked in API responses.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from typing import Any, Literal

import httpx
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.monitoring.checker import classify_exception
from app.monitoring.http import safe_request, verified_ssl_context
from app.security.redact import sanitize_message
from app.security.ssrf import Resolver, validate_url_static


class NotificationError(Exception):
    def __init__(self, message: str, *, transient: bool = True) -> None:
        super().__init__(message)
        self.transient = transient


@dataclass
class Message:
    event_type: str
    title: str
    text: str
    payload: dict[str, Any]


class EmailConfig(BaseModel):
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(default=587, ge=1, le=65535)
    security: Literal["starttls", "ssl", "none"] = "starttls"
    username: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, max_length=1024)
    from_address: EmailStr
    to_addresses: list[EmailStr] = Field(min_length=1, max_length=20)


class TelegramConfig(BaseModel):
    bot_token: str = Field(pattern=r"^[0-9]+:[A-Za-z0-9_-]+$", max_length=200)
    chat_id: str = Field(min_length=1, max_length=64)


def _https_url(v: str) -> str:
    if not v.startswith("https://"):
        raise ValueError("Webhook URL must use https://")
    validate_url_static(v)
    return v


class _HttpsWebhookConfig(BaseModel):
    webhook_url: str = Field(max_length=2048)

    @field_validator("webhook_url")
    @classmethod
    def _url(cls, v: str) -> str:
        return _https_url(v)


class DiscordConfig(_HttpsWebhookConfig):
    pass


class SlackConfig(_HttpsWebhookConfig):
    pass


class WebhookConfig(BaseModel):
    url: str = Field(max_length=2048)
    secret: str | None = Field(default=None, max_length=512)

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        validate_url_static(v)
        return v


CONFIG_MODELS: dict[str, type[BaseModel]] = {
    "email": EmailConfig,
    "telegram": TelegramConfig,
    "discord": DiscordConfig,
    "slack": SlackConfig,
    "webhook": WebhookConfig,
}

SECRET_FIELDS: dict[str, tuple[str, ...]] = {
    "email": ("password",),
    "telegram": ("bot_token",),
    "discord": ("webhook_url",),
    "slack": ("webhook_url",),
    "webhook": ("secret",),
}

USER_AGENT = "APIWatch-Notifier"


async def _post_json(
    url: str,
    body: dict[str, Any],
    headers: dict[str, str] | None = None,
    *,
    resolver: Resolver | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    raw = json.dumps(body).encode()
    all_headers = {"Content-Type": "application/json", "User-Agent": USER_AGENT, **(headers or {})}
    try:
        resp = await safe_request(
            "POST",
            url,
            headers=all_headers,
            content=raw,
            timeout=15,
            follow_redirects=False,
            max_body_bytes=4096,
            resolver=resolver,
            transport=transport,
        )
    except Exception as e:
        category, msg = classify_exception(e)
        raise NotificationError(msg, transient=category != "blocked") from e
    if resp.status_code >= 300:
        transient = resp.status_code == 429 or resp.status_code >= 500
        raise NotificationError(f"Provider responded with HTTP {resp.status_code}", transient=transient)


def _send_email_sync(cfg: EmailConfig, msg: Message) -> None:
    email = EmailMessage()
    email["Subject"] = msg.title
    email["From"] = cfg.from_address
    email["To"] = ", ".join(cfg.to_addresses)
    email["Date"] = formatdate(localtime=False)
    email["Message-ID"] = make_msgid(domain="apiwatch.local")
    email.set_content(msg.text + "\n\n-- \nSent by your self-hosted APIWatch instance.")
    try:
        if cfg.security == "ssl":
            server: smtplib.SMTP = smtplib.SMTP_SSL(cfg.host, cfg.port, timeout=20, context=verified_ssl_context())
        else:
            server = smtplib.SMTP(cfg.host, cfg.port, timeout=20)
        with server:
            if cfg.security == "starttls":
                server.starttls(context=ssl.create_default_context())
            if cfg.username:
                server.login(cfg.username, cfg.password or "")
            server.send_message(email)
    except smtplib.SMTPAuthenticationError as e:
        raise NotificationError("SMTP authentication failed", transient=False) from e
    except smtplib.SMTPRecipientsRefused as e:
        raise NotificationError("SMTP server refused the recipients", transient=False) from e
    except (smtplib.SMTPException, OSError) as e:
        raise NotificationError(sanitize_message(f"SMTP error: {e}")) from e


async def send(
    channel_type: str,
    config: dict[str, Any],
    msg: Message,
    *,
    resolver: Resolver | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    model = CONFIG_MODELS[channel_type].model_validate(config)
    kw: dict[str, Any] = {"resolver": resolver, "transport": transport}
    if isinstance(model, EmailConfig):
        await asyncio.to_thread(_send_email_sync, model, msg)
    elif isinstance(model, TelegramConfig):
        await _post_json(
            f"https://api.telegram.org/bot{model.bot_token}/sendMessage",
            {"chat_id": model.chat_id, "text": f"{msg.title}\n\n{msg.text}"[:4000], "disable_web_page_preview": True},
            **kw,
        )
    elif isinstance(model, DiscordConfig):
        await _post_json(model.webhook_url, {"content": f"**{msg.title}**\n{msg.text}"[:2000]}, **kw)
    elif isinstance(model, SlackConfig):
        await _post_json(model.webhook_url, {"text": f"*{msg.title}*\n{msg.text}"[:3000]}, **kw)
    elif isinstance(model, WebhookConfig):
        body = {"title": msg.title, "message": msg.text, **msg.payload}
        headers = {"X-APIWatch-Event": msg.event_type}
        if model.secret:
            raw = json.dumps(body).encode()
            sig = hmac.new(model.secret.encode(), raw, hashlib.sha256).hexdigest()
            headers["X-APIWatch-Signature"] = f"sha256={sig}"
        await _post_json(model.url, body, headers, **kw)
    else:  # pragma: no cover
        raise NotificationError(f"Unknown channel type {channel_type}", transient=False)

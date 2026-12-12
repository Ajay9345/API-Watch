"""Optional single-administrator authentication.

* ``AUTH_ENABLED=false`` (default): no login; intended for trusted private
  networks only. The UI shows a warning.
* ``AUTH_ENABLED=true``: every API route except health checks and the auth
  endpoints requires a valid session.

Sessions are random tokens stored hashed (SHA-256) in the database and sent in
an HttpOnly, SameSite=Lax cookie. State-changing requests must also send the
per-session CSRF token in the ``X-CSRF-Token`` header (double submit).
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from dataclasses import dataclass
from datetime import timedelta

from fastapi import Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db, utcnow
from app.errors import APIError
from app.models import AdminSession, AdminUser, ApplicationSettings
from app.security.passwords import hash_password

log = logging.getLogger("apiwatch.auth")

SESSION_COOKIE = "apiwatch_session"
CSRF_COOKIE = "apiwatch_csrf"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@dataclass
class Principal:
    username: str
    user_id: int | None
    session: AdminSession | None


ANONYMOUS_ADMIN = Principal(username="admin", user_id=None, session=None)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def cookie_secure(request: Request) -> bool:
    mode = get_settings().cookie_secure
    if mode == "true":
        return True
    if mode == "false":
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    return proto.split(",")[0].strip() == "https"


def create_session(db: Session, user: AdminUser, request: Request, response: Response) -> AdminSession:
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    ttl = timedelta(hours=get_settings().session_ttl_hours)
    sess = AdminSession(user_id=user.id, token_hash=_hash_token(token), csrf_token=csrf, expires_at=utcnow() + ttl)
    db.add(sess)
    secure = cookie_secure(request)
    max_age = int(ttl.total_seconds())
    response.set_cookie(SESSION_COOKIE, token, max_age=max_age, httponly=True, secure=secure, samesite="lax", path="/")
    response.set_cookie(CSRF_COOKIE, csrf, max_age=max_age, httponly=False, secure=secure, samesite="lax", path="/")
    return sess


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


def session_from_request(db: Session, request: Request) -> AdminSession | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    sess = db.scalar(select(AdminSession).where(AdminSession.token_hash == _hash_token(token)))
    if sess is None or sess.expires_at <= utcnow():
        return None
    return sess


def require_auth(request: Request, db: Session = Depends(get_db)) -> Principal:
    if not get_settings().auth_enabled:
        return ANONYMOUS_ADMIN
    sess = session_from_request(db, request)
    if sess is None:
        raise APIError(401, "Authentication required")
    if request.method not in SAFE_METHODS:
        sent = request.headers.get("x-csrf-token", "")
        if not sent or not hmac.compare_digest(sent, sess.csrf_token):
            raise APIError(403, "Missing or invalid CSRF token", code="csrf_failed")
    return Principal(username=sess.user.username, user_id=sess.user_id, session=sess)


def admin_exists(db: Session) -> bool:
    return bool(db.scalar(select(func.count(AdminUser.id))))


def revoke_user_sessions(db: Session, user_id: int, keep_session_id: int | None = None) -> None:
    stmt = delete(AdminSession).where(AdminSession.user_id == user_id)
    if keep_session_id is not None:
        stmt = stmt.where(AdminSession.id != keep_session_id)
    db.execute(stmt)


def bootstrap_auth(db: Session) -> str | None:
    """Create the admin from env vars, or issue a one-time setup token.

    Returns the plaintext setup token when one was generated (it is logged once
    so the operator can read it with ``docker compose logs backend``).
    """
    settings = get_settings()
    app_settings = db.get(ApplicationSettings, 1)
    assert app_settings is not None
    if not settings.auth_enabled or admin_exists(db):
        if app_settings.setup_token_hash:
            app_settings.setup_token_hash = None
            db.commit()
        return None
    if settings.admin_username and settings.admin_password and settings.admin_password.get_secret_value():
        password = settings.admin_password.get_secret_value()
        if len(password) < 12:
            log.error("ADMIN_PASSWORD must be at least 12 characters; admin account not created")
        else:
            db.add(AdminUser(username=settings.admin_username, password_hash=hash_password(password)))
            app_settings.setup_token_hash = None
            db.commit()
            log.info("Created administrator account %r from environment configuration", settings.admin_username)
            return None
    token = secrets.token_urlsafe(18)
    app_settings.setup_token_hash = _hash_token(token)
    db.commit()
    log.warning("=" * 70)
    log.warning("No administrator account exists. Open APIWatch and use this one-time setup token:")
    log.warning("    SETUP TOKEN: %s", token)
    log.warning("The token changes on every restart until an administrator is created.")
    log.warning("=" * 70)
    return token


def verify_setup_token(db: Session, token: str) -> bool:
    app_settings = db.get(ApplicationSettings, 1)
    if app_settings is None or not app_settings.setup_token_hash:
        return False
    return hmac.compare_digest(app_settings.setup_token_hash, _hash_token(token))

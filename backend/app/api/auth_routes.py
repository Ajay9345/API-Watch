"""Login, logout, password change and first administrator setup."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import audit
from app.auth import (
    Principal,
    admin_exists,
    clear_session_cookies,
    client_ip,
    create_session,
    require_auth,
    revoke_user_sessions,
    session_from_request,
    verify_setup_token,
)
from app.config import get_settings
from app.db import get_db, utcnow
from app.errors import APIError
from app.models import AdminSession, AdminUser, ApplicationSettings
from app.ratelimit import limiter
from app.schemas import AuthStatus, ChangePasswordIn, LoginIn, SetupAdminIn
from app.security.passwords import DUMMY_HASH, hash_password, needs_rehash, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status", response_model=AuthStatus)
def status(request: Request, db: Session = Depends(get_db)) -> AuthStatus:
    settings = get_settings()
    row = db.get(ApplicationSettings, 1)
    onboarding = bool(row and row.onboarding_completed)
    if not settings.auth_enabled:
        return AuthStatus(
            auth_enabled=False, authenticated=True, username=None, admin_exists=False, onboarding_completed=onboarding
        )
    sess = session_from_request(db, request)
    return AuthStatus(
        auth_enabled=True,
        authenticated=sess is not None,
        username=sess.user.username if sess else None,
        admin_exists=admin_exists(db),
        # Only reveal onboarding state to authenticated users.
        onboarding_completed=onboarding if sess else True,
        csrf_token=sess.csrf_token if sess else None,
    )


def _rate_limit(request: Request, scope: str, username: str = "") -> None:
    limit = get_settings().login_rate_limit_per_minute
    ip = client_ip(request)
    if not limiter.hit(f"{scope}:ip:{ip}", limit) or (
        username and not limiter.hit(f"{scope}:user:{username.lower()}", limit * 2)
    ):
        raise APIError(429, "Too many attempts. Wait a minute and try again.")


@router.post("/login", response_model=AuthStatus)
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> AuthStatus:
    if not get_settings().auth_enabled:
        raise APIError(400, "Authentication is disabled on this installation")
    _rate_limit(request, "login", data.username)
    user = db.scalar(select(AdminUser).where(AdminUser.username == data.username))
    if user is None:
        verify_password(DUMMY_HASH, data.password)  # equalise timing
        raise APIError(401, "Invalid username or password")
    if not verify_password(user.password_hash, data.password):
        audit(db, data.username, "auth.login_failed", ip=client_ip(request))
        db.commit()
        raise APIError(401, "Invalid username or password")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    user.last_login_at = utcnow()
    sess = create_session(db, user, request, response)
    audit(db, user.username, "auth.login", ip=client_ip(request))
    db.commit()
    row = db.get(ApplicationSettings, 1)
    return AuthStatus(
        auth_enabled=True,
        authenticated=True,
        username=user.username,
        admin_exists=True,
        onboarding_completed=bool(row and row.onboarding_completed),
        csrf_token=sess.csrf_token,
    )


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> Response:
    sess = session_from_request(db, request)
    if sess is not None:
        db.delete(sess)
        db.commit()
    out = Response(status_code=204)
    clear_session_cookies(out)
    return out


@router.post("/setup", response_model=AuthStatus, status_code=201)
def setup_admin(data: SetupAdminIn, request: Request, response: Response, db: Session = Depends(get_db)) -> AuthStatus:
    """Create the single administrator using the one-time token printed in the backend logs."""
    if not get_settings().auth_enabled:
        raise APIError(400, "Authentication is disabled on this installation")
    _rate_limit(request, "setup")
    if admin_exists(db):
        raise APIError(409, "An administrator already exists")
    if not verify_setup_token(db, data.setup_token):
        raise APIError(403, "Invalid setup token. Find it in the backend logs.")
    user = AdminUser(username=data.username, password_hash=hash_password(data.password))
    db.add(user)
    row = db.get(ApplicationSettings, 1)
    assert row is not None
    row.setup_token_hash = None
    db.flush()
    sess = create_session(db, user, request, response)
    audit(db, user.username, "auth.admin_created", ip=client_ip(request))
    db.commit()
    return AuthStatus(
        auth_enabled=True,
        authenticated=True,
        username=user.username,
        admin_exists=True,
        onboarding_completed=row.onboarding_completed,
        csrf_token=sess.csrf_token,
    )


@router.post("/change-password", status_code=204)
def change_password(
    data: ChangePasswordIn,
    request: Request,
    db: Session = Depends(get_db),
    principal: Principal = Depends(require_auth),
) -> Response:
    if principal.user_id is None:
        raise APIError(400, "Authentication is disabled on this installation")
    _rate_limit(request, "password")
    user = db.get(AdminUser, principal.user_id)
    assert user is not None
    if not verify_password(user.password_hash, data.current_password):
        raise APIError(403, "Current password is incorrect", code="invalid_password")
    if data.new_password == data.current_password:
        raise APIError(422, "The new password must be different")
    user.password_hash = hash_password(data.new_password)
    # Sign out every other session.
    revoke_user_sessions(db, user.id, keep_session_id=principal.session.id if principal.session else None)
    audit(db, principal, "auth.password_changed")
    db.commit()
    return Response(status_code=204)


__all__ = ["AdminSession", "router"]

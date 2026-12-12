"""Authentication, CSRF, rate limiting, setup flow and password changes."""

import pytest
from sqlalchemy import select

from app.auth import CSRF_COOKIE, bootstrap_auth
from app.config import get_settings
from app.models import AdminUser
from app.security.passwords import hash_password, verify_password

PASSWORD = "correct horse battery"


@pytest.fixture
def auth_on():
    get_settings().auth_enabled = True
    get_settings().login_rate_limit_per_minute = 5


@pytest.fixture
def admin(db, auth_on):
    db.add(AdminUser(username="admin", password_hash=hash_password(PASSWORD)))
    db.commit()


def login(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["csrf_token"]


def test_auth_disabled_allows_access(client):
    assert client.get("/api/monitors").status_code == 200
    status = client.get("/api/auth/status").json()
    assert status["auth_enabled"] is False and status["authenticated"] is True


def test_protected_routes_require_login(client, admin):
    for path in ["/api/monitors", "/api/incidents", "/api/notifications", "/api/settings", "/api/overview"]:
        r = client.get(path)
        assert r.status_code == 401, path
        assert r.json()["error"]["code"] == "unauthorized"
    assert client.get("/api/health").status_code == 200


def test_login_logout_flow(client, admin):
    csrf = login(client)
    assert client.cookies.get(CSRF_COOKIE) == csrf
    assert client.get("/api/monitors").status_code == 200
    status = client.get("/api/auth/status").json()
    assert status["authenticated"] and status["username"] == "admin"
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.clear()
    assert client.get("/api/monitors").status_code == 401


def test_session_cookie_flags(client, admin):
    r = client.post("/api/auth/login", json={"username": "admin", "password": PASSWORD})
    cookies = r.headers.get_list("set-cookie")
    session = next(c for c in cookies if c.startswith("apiwatch_session="))
    assert "HttpOnly" in session and "SameSite=lax" in session
    assert PASSWORD not in r.text


def test_secure_cookie_behind_https_proxy(client, admin):
    r = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": PASSWORD},
        headers={"X-Forwarded-Proto": "https"},
    )
    assert "Secure" in next(c for c in r.headers.get_list("set-cookie") if c.startswith("apiwatch_session="))


def test_wrong_password_rejected(client, admin):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "nope"})
    assert r.status_code == 401
    r = client.post("/api/auth/login", json={"username": "ghost", "password": "nope"})
    assert r.status_code == 401


def test_csrf_required_for_mutations(client, admin, server):
    csrf = login(client)
    payload = {"name": "x", "url": server.url("/ok"), "interval_seconds": 60}
    r = client.post("/api/monitors", json=payload)
    assert r.status_code == 403 and r.json()["error"]["code"] == "csrf_failed"
    r = client.post("/api/monitors", json=payload, headers={"X-CSRF-Token": "wrong"})
    assert r.status_code == 403
    r = client.post("/api/monitors", json=payload, headers={"X-CSRF-Token": csrf})
    assert r.status_code == 201


def test_login_rate_limited(client, admin):
    for _ in range(5):
        client.post("/api/auth/login", json={"username": "admin", "password": "bad"})
    r = client.post("/api/auth/login", json={"username": "admin", "password": PASSWORD})
    assert r.status_code == 429


def test_setup_token_flow(client, db, auth_on, caplog):
    token = bootstrap_auth(db)
    assert token
    status = client.get("/api/auth/status").json()
    assert status["admin_exists"] is False and status["authenticated"] is False
    bad = client.post("/api/auth/setup", json={"setup_token": "wrong", "username": "root", "password": PASSWORD})
    assert bad.status_code == 403
    short = client.post("/api/auth/setup", json={"setup_token": token, "username": "root", "password": "short"})
    assert short.status_code == 422
    r = client.post("/api/auth/setup", json={"setup_token": token, "username": "root", "password": PASSWORD})
    assert r.status_code == 201 and r.json()["authenticated"] is True
    again = client.post("/api/auth/setup", json={"setup_token": token, "username": "xyz", "password": PASSWORD})
    assert again.status_code == 409
    user = db.scalars(select(AdminUser)).one()
    assert user.password_hash.startswith("$argon2id$")


def test_admin_bootstrap_from_environment(db, auth_on):
    from pydantic import SecretStr

    get_settings().admin_username = "ops"
    get_settings().admin_password = SecretStr(PASSWORD)
    assert bootstrap_auth(db) is None
    user = db.scalars(select(AdminUser)).one()
    assert user.username == "ops" and verify_password(user.password_hash, PASSWORD)


def test_change_password_revokes_other_sessions(client, admin):
    from fastapi.testclient import TestClient

    from app.main import app

    other = TestClient(app)
    other.post("/api/auth/login", json={"username": "admin", "password": PASSWORD})
    assert other.get("/api/monitors").status_code == 200

    csrf = login(client)
    r = client.post(
        "/api/auth/change-password",
        json={"current_password": "wrong-password", "new_password": "another long password"},
        headers={"X-CSRF-Token": csrf},
    )
    assert r.status_code == 403
    r = client.post(
        "/api/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "another long password"},
        headers={"X-CSRF-Token": csrf},
    )
    assert r.status_code == 204
    assert client.get("/api/monitors").status_code == 200
    assert other.get("/api/monitors").status_code == 401
    client.cookies.clear()
    r = client.post("/api/auth/login", json={"username": "admin", "password": "another long password"})
    assert r.status_code == 200


def test_password_hashing():
    h = hash_password("a long enough password")
    assert h.startswith("$argon2id$")
    assert verify_password(h, "a long enough password")
    assert not verify_password(h, "wrong")
    assert not verify_password("not-a-hash", "x")

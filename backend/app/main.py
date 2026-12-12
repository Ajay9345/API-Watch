"""FastAPI application factory."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.api import auth_routes, incidents, monitors, notifications, system
from app.auth import bootstrap_auth, client_ip
from app.config import get_settings
from app.db import get_sessionmaker
from app.errors import error_body, install_error_handlers
from app.logging_config import configure_logging
from app.models import ApplicationSettings
from app.ratelimit import limiter

log = logging.getLogger("apiwatch")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
}


def _bootstrap() -> None:
    with get_sessionmaker()() as db:
        if db.get(ApplicationSettings, 1) is None:
            db.add(ApplicationSettings(id=1))
            db.commit()
        bootstrap_auth(db)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    try:
        _bootstrap()
    except Exception:
        log.exception("Startup bootstrap failed (are migrations applied?)")
    if not settings.auth_enabled:
        log.warning("AUTH_ENABLED=false: do not expose this installation to untrusted networks.")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="APIWatch API",
        version=__version__,
        description="Self-hosted API monitoring. All timestamps are UTC (ISO 8601).",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    install_error_handlers(app)

    if settings.cors_origin_list:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origin_list,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "DELETE"],
            allow_headers=["Content-Type", "X-CSRF-Token"],
        )

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        # Request size limit (Content-Length based; bodies are also bounded by schemas).
        length = request.headers.get("content-length")
        if length and (not length.isdigit() or int(length) > settings.max_request_body_bytes):
            return JSONResponse(error_body("payload_too_large", "Request body too large"), status_code=413)
        if request.url.path.startswith("/api/") and request.url.path not in ("/api/health", "/api/ready"):
            if not limiter.hit(f"api:{client_ip(request)}", settings.api_rate_limit_per_minute):
                return JSONResponse(error_body("rate_limited", "Too many requests"), status_code=429)
        response = await call_next(request)
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)
        if request.url.path.startswith("/api/docs"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https:"
            )
        else:
            response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        return response

    for r in (system.router, auth_routes.router, monitors.router, incidents.router, notifications.router):
        app.include_router(r)
    return app


app = create_app()

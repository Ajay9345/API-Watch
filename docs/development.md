# Development

## Prerequisites

Python 3.12+, Node.js 22+, Docker (for PostgreSQL).

## Run from source

```bash
# PostgreSQL on localhost:5432
docker compose -f docker-compose.dev.yml up -d

# Backend + worker
cd backend
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
export DATABASE_URL=postgresql+psycopg://apiwatch:apiwatch-dev-only@localhost:5432/apiwatch
export DATA_DIR=./.data ENVIRONMENT=development
export ALLOWED_PRIVATE_CIDRS=127.0.0.0/8   # lets you monitor local test servers
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8000      # terminal 1
.venv/bin/python -m app.worker                            # terminal 2

# Frontend (proxies /api to BACKEND_URL)
cd frontend && npm ci
BACKEND_URL=http://localhost:8000 npm run dev             # http://localhost:3000
```

Interactive API docs: http://localhost:8000/api/docs (or `/api/docs` through the frontend).

## Tests

### Backend (pytest)

The tests use a real PostgreSQL database and apply the Alembic migrations
(down, then up) at the start of the session, so migrations are tested too.
**The test database is wiped.**

```bash
createdb -h localhost -U apiwatch apiwatch_test        # once
cd backend
TEST_DATABASE_URL=postgresql+psycopg://apiwatch:apiwatch-dev-only@localhost:5432/apiwatch_test .venv/bin/pytest
.venv/bin/ruff check app tests && .venv/bin/mypy app
```

Outbound HTTP is tested against local servers started by the fixtures (HTTP,
self-signed TLS, SMTP via aiosmtpd) and `httpx.MockTransport`. Nothing contacts
the public internet, except one test that expects a `.invalid` name to fail DNS
resolution.

### Frontend (Vitest + React Testing Library)

```bash
cd frontend
npm test            # unit/component tests
npm run lint && npm run typecheck
```

### End-to-end (Playwright)

The E2E test drives the real application: onboarding, creating a monitor
against a controllable target server, a manual check, a simulated outage,
incident creation, recovery and the check history.

Against a local stack (backend, worker and frontend running as above, with
`ALLOWED_PRIVATE_CIDRS=127.0.0.0/8`):

```bash
cd frontend
npx playwright install chromium
npx playwright test              # starts e2e/target-server.mjs on :4010
```

Against Docker Compose (what CI runs):

```bash
./scripts/init-env.sh && sed -i.bak 's/^AUTH_ENABLED=.*/AUTH_ENABLED=false/' .env
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build --wait
cd frontend
E2E_TARGET_URL=http://target:4010/health E2E_SKIP_TARGET=1 npx playwright test
```

## Database migrations

```bash
cd backend
.venv/bin/alembic revision --autogenerate -m "describe change"
# review the generated file in alembic/versions/, then
.venv/bin/alembic upgrade head && .venv/bin/alembic check
```

## Project layout

See [architecture.md](architecture.md).

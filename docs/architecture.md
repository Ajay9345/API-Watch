# Architecture

```
            Browser
               │  HTTPS (your reverse proxy)
               ▼
        ┌──────────────┐  /api/* proxied at runtime   ┌──────────────┐
        │   frontend   │ ────────────────────────────▶ │   backend    │  FastAPI (REST, auth,
        │  Next.js UI  │                               │  :8000       │  manual checks, migrations)
        └──────────────┘                               └──────┬───────┘
          only published port                                 │ SQL
                                                              ▼
        ┌──────────────┐          SQL (row locks)      ┌──────────────┐
        │    worker    │ ◀───────────────────────────▶ │  PostgreSQL  │  internal network only
        │ checks, SSL, │                               └──────────────┘
        │ notifications│ ──▶ your APIs / SMTP / Telegram / Discord / Slack / webhooks
        └──────────────┘
```

## Components

| Path | Responsibility |
|---|---|
| `backend/app/main.py` | FastAPI app, security headers, body limit, rate limit, error format |
| `backend/app/api/` | REST routes: monitors, incidents, notifications, settings, auth, overview, analytics |
| `backend/app/models.py` | SQLAlchemy models; `alembic/versions/` holds the migrations |
| `backend/app/monitoring/http.py` | SSRF-safe HTTP client (DNS pinning, per-hop validation) |
| `backend/app/monitoring/checker.py` | Executes one check and classifies errors. No database access |
| `backend/app/monitoring/engine.py` | Applies an outcome: status, retries, incidents, change detection, SSL, queueing notifications |
| `backend/app/monitoring/scheduler.py` | Claims due monitors (`FOR UPDATE SKIP LOCKED` + lease) |
| `backend/app/worker.py` | Worker loop: bounded concurrency, notification dispatch, retention, heartbeat |
| `backend/app/notifications/` | Providers, queue and dispatcher |
| `backend/app/security/` | SSRF rules, encryption, password hashing, redaction |
| `frontend/src/app/` | Next.js App Router pages; `api/[...path]` is the backend proxy |
| `website/` | Static project website (deployable to Vercel) |

## Key decisions

- **One scheduler.** Only the worker schedules checks. The API never runs
  background jobs, so scaling or restarting it cannot double-schedule. Several
  workers are also safe: claims use row locks plus a lease that expires if a
  worker dies mid-check.
- **Database-driven scheduling.** Each monitor stores `next_check_at`. After a
  restart, overdue monitors are checked once and their schedule moves forward
  (no catch-up bursts). The number of claims never exceeds free concurrency slots.
- **Outcome processing under a row lock.** Scheduled and manual checks lock the
  monitor row while applying results. A partial unique index guarantees at most
  one active incident per monitor and condition (availability or content).
- **Synchronous SQLAlchemy, async HTTP.** Checks run as asyncio tasks with httpx.
  Database writes run in threads. This keeps the data layer simple and the
  network layer concurrent.
- **No Redis or queue.** Notifications are a table (`notification_events`) polled
  by the worker with `SKIP LOCKED`, giving retries, history and deduplication for free.
- **Runtime proxy in the frontend.** The browser only ever talks to one origin.
  `BACKEND_URL` is read at runtime, so the same image works anywhere.

## Data model

`application_settings` (single row) · `admin_users` · `admin_sessions` ·
`monitors` · `monitor_checks` (indexed by monitor + time, and by time) ·
`incidents` (partial unique index on active incidents) · `notification_channels` ·
`monitor_notification_channels` · `notification_events` (unique on channel +
dedupe key) · `response_baselines` · `audit_events`. All timestamps are
`timestamptz` in UTC.

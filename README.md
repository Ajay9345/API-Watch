<p align="center">
  <img src="frontend/public/icon.svg" width="56" alt="" />
</p>

<h1 align="center">APIWatch</h1>
<p align="center"><b>Monitor your APIs. On your infrastructure.</b></p>
<p align="center">
  Free, open-source, self-hosted API monitoring: uptime, response times, incidents,
  response-change detection, SSL expiry and notifications. Your server, your data,
  no cloud account, no telemetry.
</p>

<p align="center">
  <a href="https://apiwatch.ajaynextgen.com">Website</a> ·
  <a href="docs/installation.md">Install</a> ·
  <a href="docs/">Documentation</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">AGPL-3.0</a>
</p>

![APIWatch dashboard](docs/screenshots/dashboard-light.png)

## Features

- **HTTP(S) monitoring**: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS; 1–60 minute
  intervals; headers, bodies, basic/bearer auth; expected codes (`200`, `200-299`, `2xx`).
- **Correct pass/fail**: an HTTP 500 is a failure. Status, keyword assertions and
  timeouts decide whether a check passes.
- **Reliable worker**: a separate container with database-driven scheduling,
  row-lock claiming, bounded concurrency and retries before alerting. It
  survives restarts without catch-up bursts.
- **Incidents**: open → acknowledged → resolved, with automatic recovery and no
  duplicate incidents (enforced by a database constraint).
- **Response change detection**: JSON-aware fingerprints with ignored fields or
  selected JSON paths and a resettable baseline. Bodies are never stored.
- **SSL certificate monitoring**: validity, issuer, expiry and alerts at 30/14/7/3 days.
- **Notifications**: SMTP email, Telegram, Discord, Slack and signed webhooks, with
  retries, history, rate limiting and deduplication.
- **Analytics**: uptime, average/min/max/p95 latency and failure breakdowns over
  24h / 7d / 30d / 90d, computed from stored checks.
- **Secure by default**: SSRF protection with DNS pinning and per-redirect
  validation, secrets encrypted at rest, optional login (Argon2id, CSRF, rate
  limits), non-root containers, internal-only database.
- **Lightweight**: four containers and PostgreSQL only. No Redis, no queue, no cloud.

## Screenshots

| Monitor details | Incidents | Dark mode |
|---|---|---|
| ![Monitor](docs/screenshots/monitor-light.png) | ![Incidents](docs/screenshots/incidents-light.png) | ![Dark](docs/screenshots/dashboard-dark.png) |

## Quick start

Requirements: a Linux server (or any machine) with Docker Engine 24+ and Docker Compose v2.

```bash
git clone https://github.com/Ajay9345/API-Watch.git apiwatch
cd apiwatch
./scripts/init-env.sh        # writes .env with random secrets and prints the admin password
docker compose up -d
```

Open **http://&lt;server&gt;:3000**, sign in as `admin`, and follow the setup
steps. Prefer to configure by hand? `cp .env.example .env`, set
`POSTGRES_PASSWORD` (plus `ENCRYPTION_KEY` and `ADMIN_PASSWORD`), then `docker compose up -d`.

## Architecture

```
browser ──HTTPS──▶ reverse proxy ──▶ frontend (Next.js, :3000, the only published port)
                                        │ /api/* (runtime proxy)
                                        ▼
                                     backend (FastAPI) ──┐
                                                         ├──▶ PostgreSQL (internal network)
                         worker (checks, SSL, alerts) ───┘
                            └──▶ your APIs, SMTP, Telegram, Discord, Slack, webhooks
```

Details: [docs/architecture.md](docs/architecture.md).

**Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui-style
components, Recharts, React Hook Form + Zod · Python 3.12, FastAPI, Pydantic,
SQLAlchemy 2, Alembic, httpx · PostgreSQL 16 · Docker Compose · pytest, Vitest,
Playwright.

## Configuration

All options are environment variables in `.env`. See
[docs/configuration.md](docs/configuration.md) for the full table.

| Variable | Default | |
|---|---|---|
| `POSTGRES_PASSWORD` | required | Database password |
| `ENCRYPTION_KEY` | generated in volume | Encrypts stored credentials. **Back it up** |
| `AUTH_ENABLED` | `true` | Require the administrator login |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / – | Initial admin (otherwise a one-time setup token is logged) |
| `APIWATCH_BIND` / `APIWATCH_PORT` | `0.0.0.0` / `3000` | Where the UI is published |
| `ALLOWED_PRIVATE_CIDRS` | empty | Private ranges monitors may reach (SSRF allowlist) |
| `WORKER_MAX_CONCURRENCY` | `20` | Parallel checks |
| `APIWATCH_VERSION` | `0.1.0` | Image tag to run |

## Docker deployment

`docker-compose.yml` runs `postgres`, `backend`, `worker` and `frontend` with
health checks, restart policies, memory limits, log rotation and persistent
volumes (`postgres-data`, `apiwatch-data`). PostgreSQL has no published port
and sits on an internal network; only the UI port is published. Images are
published to GHCR as `ghcr.io/ajay9345/apiwatch-backend` and
`ghcr.io/ajay9345/apiwatch-frontend` with semantic version tags. If the images
cannot be pulled, Compose builds them from source.

## HTTPS

Put a reverse proxy in front of APIWatch and set `APIWATCH_BIND=127.0.0.1` and
`COOKIE_SECURE=true`. With Caddy:

```caddy
apiwatch.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

nginx and Traefik examples: [docs/deployment.md](docs/deployment.md).

## Backup and restore

```bash
docker compose exec -T postgres pg_dump -U apiwatch -d apiwatch -Fc > apiwatch-$(date +%F).dump
cp .env env.backup           # holds ENCRYPTION_KEY
```

Restore steps and cron examples: [docs/backup-restore.md](docs/backup-restore.md).

## Upgrading

```bash
git fetch --tags && git checkout vX.Y.Z
sed -i 's/^APIWATCH_VERSION=.*/APIWATCH_VERSION=X.Y.Z/' .env
docker compose pull && docker compose up -d      # migrations run automatically
```

See [docs/upgrading.md](docs/upgrading.md) (and back up first).

## Troubleshooting

`docker compose ps` and `docker compose logs backend worker` answer most
questions. Common problems and fixes are in
[docs/troubleshooting.md](docs/troubleshooting.md). Forgot the password?
`docker compose exec -it backend python -m app.cli reset-password admin`.

## Security considerations

- Keep `AUTH_ENABLED=true` unless the instance is only reachable from a trusted network.
- Always serve APIWatch over HTTPS.
- Monitors cannot reach private or metadata addresses unless you allow ranges with
  `ALLOWED_PRIVATE_CIDRS`. Allow as little as possible.
- Back up `ENCRYPTION_KEY`. You are responsible for host updates, firewalling and backups.

Read [docs/security.md](docs/security.md) and report vulnerabilities privately
as described in [SECURITY.md](SECURITY.md).

## Documentation

[Installation](docs/installation.md) · [Configuration](docs/configuration.md) ·
[Deployment & HTTPS](docs/deployment.md) · [Monitoring guide](docs/monitoring.md) ·
[Notifications](docs/notifications.md) · [Security](docs/security.md) ·
[Backup & restore](docs/backup-restore.md) · [Upgrading](docs/upgrading.md) ·
[Troubleshooting](docs/troubleshooting.md) · [Development](docs/development.md) ·
[Architecture](docs/architecture.md) · [Third-party licenses](docs/third-party-licenses.md)

The REST API is self-documented at `/api/docs` (OpenAPI) on every installation.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Use GitHub Issues for bugs and
Discussions for questions and ideas.

## License

[GNU AGPL-3.0](LICENSE). You may use, modify and self-host APIWatch freely. If
you offer a modified version to others over a network, you must make your
source code available under the same license.

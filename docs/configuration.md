# Configuration

All deployment configuration uses environment variables in `.env`, which
`docker-compose.yml` passes to the containers. Settings that can change at
runtime (retention, defaults, SSL alert thresholds) are edited on the
**Settings** page and stored in the database.

After editing `.env`, apply the change with `docker compose up -d`.

## Core

| Variable | Default | Description |
|---|---|---|
| `APIWATCH_IMAGE` | `ghcr.io/ajay9345/apiwatch` | Image prefix; `-backend` / `-frontend` are appended |
| `APIWATCH_VERSION` | `0.1.0` | Image tag. Pin a version; do not rely on `latest` |
| `APIWATCH_BIND` | `0.0.0.0` | Interface the UI is published on. Use `127.0.0.1` behind a local reverse proxy |
| `APIWATCH_PORT` | `3000` | Published port of the UI |
| `POSTGRES_USER` / `POSTGRES_DB` | `apiwatch` | Database user and name |
| `POSTGRES_PASSWORD` | **required** | Database password (letters and digits only, or URL-encode it) |
| `ENCRYPTION_KEY` | generated | Key for secrets at rest. Any string, or `openssl rand -base64 32`. If empty, a key is generated in the `apiwatch-data` volume (`/data/encryption.key`) |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR` |

> **Back up the encryption key.** Without it, stored notification credentials and
> monitor secrets cannot be decrypted; monitors with secret headers fail and
> channels must be re-entered. Do not change `ENCRYPTION_KEY` after storing secrets.

## Authentication

| Variable | Default | Description |
|---|---|---|
| `AUTH_ENABLED` | `true` in `.env.example`, `false` if unset | Require login for the UI and API |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | – | Create the administrator on first start (only if none exists). Password ≥ 12 characters. Otherwise a one-time setup token is logged |
| `SESSION_TTL_HOURS` | `168` | Session lifetime |
| `COOKIE_SECURE` | `auto` | `auto` sets `Secure` cookies when `X-Forwarded-Proto: https`; `true`/`false` force it |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | `5` | Failed-login throttle per client IP (and 2× per username) |

With `AUTH_ENABLED=false` there is no login at all. Only use this on a trusted
private network or behind another access layer (VPN, SSO proxy).

## Outbound requests (SSRF policy)

| Variable | Default | Description |
|---|---|---|
| `ALLOWED_PRIVATE_CIDRS` | empty | Comma-separated private ranges monitors may reach, e.g. `10.20.0.0/16,192.168.1.10/32` |
| `ALLOW_PRIVATE_NETWORKS` | `false` | Allow **all** private, loopback and link-local targets. Not recommended |

Cloud metadata addresses (`169.254.169.254`, `fd00:ec2::254`, `100.100.100.200`, ...)
are always blocked. See [security.md](security.md#monitoring-internal-services).

## Monitoring engine

| Variable | Default | Description |
|---|---|---|
| `WORKER_MAX_CONCURRENCY` | `20` | Maximum checks running at the same time |
| `WORKER_POLL_INTERVAL` | `5` | Seconds between scheduler polls |
| `WORKER_GLOBAL_TIMEOUT` | `60` | Hard limit for one check, whatever the monitor timeout |
| `MAX_TIMEOUT_SECONDS` | `60` | Highest per-monitor timeout users may set |
| `MIN_INTERVAL_SECONDS` | `60` | Shortest allowed interval (choices: 1, 5, 10, 15, 30, 60 minutes) |
| `RETRY_DELAY_SECONDS` | `30` | Delay before re-checking after an unconfirmed failure |
| `MAX_RESPONSE_BODY_BYTES` | `1048576` | Bytes read for assertions and fingerprints; the rest is counted, not read |
| `SSL_CHECK_INTERVAL_HOURS` | `6` | How often certificates are inspected |
| `WORKER_LEASE_SECONDS` | `120` | How long a claimed check is reserved before another worker may retry it |

## Notifications and API

| Variable | Default | Description |
|---|---|---|
| `NOTIFICATION_RATE_LIMIT_PER_MINUTE` | `20` | Per channel. Excess messages are delayed, not dropped |
| `NOTIFICATION_MAX_ATTEMPTS` | `5` | Delivery attempts for temporary failures (exponential backoff) |
| `API_RATE_LIMIT_PER_MINUTE` | `600` | Per client IP |
| `MAX_REQUEST_BODY_BYTES` | `1048576` | Largest accepted API request |
| `CORS_ORIGINS` | empty | Only needed if another origin calls the API directly |

## Settings page (stored in the database)

- **History retention** (default 90 days): check results and finished notification
  records older than this are deleted hourly. Monitors, baselines and incidents are kept.
- **Defaults for new monitors**: interval, timeout, retries.
- **SSL expiry alert thresholds** (default 30, 14, 7, 3 days).

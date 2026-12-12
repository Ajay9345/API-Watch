# Installation

APIWatch runs as four containers: `frontend` (web UI, the only published port),
`backend` (REST API), `worker` (runs the checks) and `postgres`. You do not need
Python, Node.js or PostgreSQL on the server, only Docker.

## Requirements

- Linux server, VPS or any machine with **Docker Engine 24+** and the **Docker Compose v2** plugin
- 1 vCPU and 1 GB RAM is enough for a small installation (the containers are
  memory-limited to 512 MB each; typical idle use is much lower)
- Outbound internet access (to reach the APIs you monitor)
- Optional: a domain name and a reverse proxy for HTTPS ([deployment.md](deployment.md))

Install Docker on Ubuntu/Debian:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in afterwards
```

## Quick start

```bash
git clone https://github.com/Ajay9345/API-Watch.git apiwatch
cd apiwatch
./scripts/init-env.sh        # creates .env with random secrets and prints the admin password
docker compose up -d
```

Open `http://<server-ip>:3000`, sign in as `admin` with the printed password,
and follow the setup steps.

If you prefer to edit the configuration by hand:

```bash
cp .env.example .env
# set POSTGRES_PASSWORD (required), ENCRYPTION_KEY and ADMIN_PASSWORD
openssl rand -hex 24        # one way to generate a password
docker compose up -d
```

If `ADMIN_PASSWORD` is empty and authentication is enabled, the backend prints
a one-time setup token. Enter it on the setup page to create the administrator:

```bash
docker compose logs backend | grep "SETUP TOKEN"
```

## Pre-built images or building from source

`docker compose up -d` first tries to pull the images named in `.env`
(`APIWATCH_IMAGE` + `APIWATCH_VERSION`, e.g. `ghcr.io/ajay9345/apiwatch-backend:0.1.0`).
If they are not available, Compose builds them from the source in this
repository. To force a local build: `docker compose up -d --build`.

## Checking that it works

```bash
docker compose ps                 # all services should be "healthy"
docker compose logs -f worker     # shows the monitoring worker
curl -s http://localhost:3000/api/health
```

The dashboard shows "Worker running" in the header when the worker is sending heartbeats.

## First-time setup

1. **Welcome**: a short explanation of what APIWatch does.
2. **First monitor**: enter a name, URL, method and interval. Everything else is optional.
3. **Alerts**: add a notification channel, or skip.
4. **Finish**: go to the dashboard. The worker checks the new monitor within seconds.

Next steps: [production deployment](deployment.md) · [configuration](configuration.md) · [monitoring guide](monitoring.md)

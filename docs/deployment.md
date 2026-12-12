# Production deployment

This guide covers a Linux VPS with a domain name and HTTPS.

## 1. Prepare the server

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER && newgrp docker
# Firewall: allow SSH and HTTPS only
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

> Docker publishes ports by editing iptables directly, which can bypass `ufw`.
> Behind a reverse proxy, set `APIWATCH_BIND=127.0.0.1` so port 3000 is only
> reachable from the server itself.

## 2. Install APIWatch

```bash
git clone https://github.com/Ajay9345/API-Watch.git /opt/apiwatch
cd /opt/apiwatch
git checkout v0.1.0            # use a release tag in production
./scripts/init-env.sh
```

Edit `.env`:

```dotenv
APIWATCH_BIND=127.0.0.1
APIWATCH_PORT=3000
AUTH_ENABLED=true
COOKIE_SECURE=true
```

```bash
docker compose up -d
docker compose ps
```

## 3. Point a domain at the server

Create an `A` (and `AAAA` if you use IPv6) record, e.g. `status-admin.example.com`,
pointing to the server's IP.

## 4. HTTPS with a reverse proxy

### Caddy (automatic certificates, recommended)

```bash
sudo apt install -y caddy
```

`/etc/caddy/Caddyfile`:

```caddy
apiwatch.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

```bash
sudo systemctl reload caddy
```

Caddy obtains and renews a Let's Encrypt certificate and sends
`X-Forwarded-Proto` and `X-Forwarded-For`, which APIWatch uses for secure
cookies and rate limiting.

### nginx

```nginx
server {
    listen 443 ssl http2;
    server_name apiwatch.example.com;
    ssl_certificate     /etc/letsencrypt/live/apiwatch.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/apiwatch.example.com/privkey.pem;

    client_max_body_size 2m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
server {
    listen 80;
    server_name apiwatch.example.com;
    return 301 https://$host$request_uri;
}
```

Get certificates with `sudo certbot --nginx -d apiwatch.example.com`.

### Traefik / existing proxies

Route your hostname to the `frontend` service on port 3000. Do not route to the
`backend` service directly; it is meant to be reached only through the frontend.

## 5. Production checklist

- [ ] `AUTH_ENABLED=true` and a strong administrator password
- [ ] HTTPS in front of APIWatch, `COOKIE_SECURE=true`
- [ ] `APIWATCH_BIND=127.0.0.1` when the proxy runs on the same host
- [ ] `.env` and the encryption key backed up somewhere safe ([backup-restore.md](backup-restore.md))
- [ ] Scheduled database backups
- [ ] A pinned `APIWATCH_VERSION` and a plan for upgrades ([upgrading.md](upgrading.md))
- [ ] Unattended OS security updates enabled

## Resource notes

The defaults suit small VPS instances. Each container has a 512 MB memory limit
(384 MB for the frontend). Check volume grows with the number of monitors,
the interval and the retention period: roughly 200 bytes per check plus indexes.
For example, 50 monitors at a 1-minute interval with 90-day retention is about
6.5 million rows. Reduce retention or increase intervals on very small disks.
No maximum monitor count has been benchmarked yet; increase
`WORKER_MAX_CONCURRENCY` if checks start running late.

# Troubleshooting

Start with the service status and logs:

```bash
docker compose ps
docker compose logs --tail=100 backend worker frontend
```

| Symptom | Cause and fix |
|---|---|
| `POSTGRES_PASSWORD is not set` | Create `.env` with `./scripts/init-env.sh` or set `POSTGRES_PASSWORD`. |
| Backend restarts, `password authentication failed` | The password in `.env` differs from the one the database volume was created with. Restore the original `.env`, or (for an empty install) `docker compose down -v` to recreate the volume. **This deletes all data.** |
| "Worker not running" banner | `docker compose logs worker`. The worker starts once the backend is healthy. Check that it is not out of memory (`docker stats`). |
| Monitor shows **Blocked destination** | The URL resolves to a private/loopback/metadata address. To monitor internal services, set `ALLOWED_PRIVATE_CIDRS` ([security.md](security.md#monitoring-internal-services)). Monitoring `localhost` from inside a container means the container itself, not the host. |
| Monitor shows **DNS failure** | The container cannot resolve the name. Test: `docker compose exec worker python -c "import socket;print(socket.getaddrinfo('example.com',443))"`. Check the host's DNS or Docker's `dns` setting. |
| **SSL/TLS error** on a site that works in the browser | The server may be missing intermediate certificates (browsers sometimes repair this; APIWatch does not), or uses a private CA. Fix the chain. Only as a last resort, disable *Verify TLS* for that monitor. |
| Every check times out | Outbound traffic may be blocked by a firewall or proxy. APIWatch does not read `HTTP(S)_PROXY`. |
| Login says "Too many attempts" | Wait one minute. Behind a reverse proxy, make sure it sends `X-Forwarded-For`; otherwise everyone shares one rate-limit key. |
| Logged out right after logging in, over plain HTTP | `COOKIE_SECURE=true` requires HTTPS. Use `auto` or `false` for HTTP-only private setups. |
| Forgot the administrator password | `docker compose exec -it backend python -m app.cli reset-password admin` |
| Notifications not arriving | Use **Send test** on the Notifications page and read the error in the delivery history. SMTP providers often need an app password, and port 587 with STARTTLS. |
| `Stored credentials could not be decrypted` | `ENCRYPTION_KEY` (or `/data/encryption.key`) changed. Restore the original key, or re-enter the channel credentials and monitor secrets. |
| Disk usage grows | Lower the retention on the Settings page. Cleanup runs hourly; run it now with `docker compose exec backend python -m app.cli run-retention`, then `docker compose exec postgres vacuumdb -U apiwatch -d apiwatch --analyze`. |
| Port 3000 already in use | Set `APIWATCH_PORT` in `.env`. |

Check readiness directly:

```bash
docker compose exec backend python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/api/ready').read())"
```

Still stuck? Open an issue with your version, the steps to reproduce, and logs
**with secrets removed**.

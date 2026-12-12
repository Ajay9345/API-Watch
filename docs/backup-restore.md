# Backup and restore

APIWatch keeps all of its state in two places:

1. **PostgreSQL**: monitors, check history, incidents, channels, settings, users
2. **The encryption key**: `ENCRYPTION_KEY` in `.env`, or `/data/encryption.key` in the
   `apiwatch-data` volume if `ENCRYPTION_KEY` is empty

Back up both. A database backup without its key restores everything except
stored secrets (notification credentials, secret headers, auth tokens).

Run the commands below from the APIWatch directory on the Docker host.

## Back up

```bash
mkdir -p backups
docker compose exec -T postgres pg_dump -U apiwatch -d apiwatch -Fc > backups/apiwatch-$(date +%F).dump
cp .env backups/env-$(date +%F)                       # contains ENCRYPTION_KEY and DB password
docker compose cp backend:/data/encryption.key backups/ 2>/dev/null || true   # only if ENCRYPTION_KEY was empty
```

Keep backups off the server (object storage, another machine) and protect them:
they contain credentials.

### Automatic daily backup (cron)

```cron
15 3 * * * cd /opt/apiwatch && docker compose exec -T postgres pg_dump -U apiwatch -d apiwatch -Fc > backups/apiwatch-$(date +\%F).dump && find backups -name '*.dump' -mtime +14 -delete
```

## Restore

```bash
# 1. Make sure .env (or encryption.key) from the backup is in place
docker compose up -d postgres
docker compose stop backend worker frontend

# 2. Restore into a clean database
docker compose exec -T postgres dropdb -U apiwatch --if-exists apiwatch
docker compose exec -T postgres createdb -U apiwatch apiwatch
docker compose exec -T postgres pg_restore -U apiwatch -d apiwatch --no-owner < backups/apiwatch-YYYY-MM-DD.dump

# 3. Restore the generated key if you used one
docker compose cp backups/encryption.key backend:/data/encryption.key   # only if applicable

# 4. Start everything (migrations run automatically)
docker compose up -d
```

Restoring onto a newer APIWatch version works; the backend applies any newer
migrations on startup. Restoring a dump made by a *newer* version onto an
*older* version is not supported.

## Moving to a new server

Copy `.env` (and `encryption.key` if applicable) and the latest dump, install
APIWatch on the new server with the same `APIWATCH_VERSION`, then follow the
restore steps.

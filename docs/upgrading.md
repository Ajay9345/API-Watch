# Upgrading

APIWatch follows semantic versioning. Read the [changelog](../CHANGELOG.md)
before upgrading, especially for a new minor or major version.

```bash
cd /opt/apiwatch
# 1. Back up first (see backup-restore.md)
docker compose exec -T postgres pg_dump -U apiwatch -d apiwatch -Fc > backups/pre-upgrade-$(date +%F).dump

# 2. Get the new release
git fetch --tags
git checkout v0.2.0
# 3. Set the image version in .env
sed -i 's/^APIWATCH_VERSION=.*/APIWATCH_VERSION=0.2.0/' .env

# 4. Pull (or build) and restart
docker compose pull          # or: docker compose build
docker compose up -d
docker compose ps
```

Database migrations are applied automatically when the backend starts. The
worker waits until the backend is healthy, so it never runs against an old schema.

**Rolling back:** check out the previous tag, set the previous `APIWATCH_VERSION`,
restore the pre-upgrade dump, and run `docker compose up -d`. Migrations are not
rolled back automatically, so restoring the dump is required.

To disable automatic migrations (for example to run them yourself), set
`RUN_MIGRATIONS=false` on the backend and run
`docker compose run --rm backend migrate`.

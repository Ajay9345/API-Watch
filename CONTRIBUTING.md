# Contributing to APIWatch

Thanks for helping. APIWatch is maintained by a small team, so focused,
well-tested pull requests are the easiest to review.

## Ground rules

- Open an issue or discussion before large changes so we can agree on direction.
- Keep the architecture simple: no new services (Redis, queues, ...) without a
  strong reason. Everything runs on PostgreSQL.
- Security matters more than convenience. Never log or return secrets, and keep
  SSRF protection on every outbound request.
- Use real data in the UI. Never add mock or placeholder metrics.

## Development setup

See [docs/development.md](docs/development.md). In short:

```bash
docker compose -f docker-compose.dev.yml up -d        # PostgreSQL on localhost:5432
cd backend && python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cd ../frontend && npm ci
```

## Before opening a pull request

```bash
# backend
cd backend
ruff check app tests && ruff format --check app tests && mypy app && pytest
# frontend
cd frontend
npm run lint && npm run typecheck && npm test
```

- Add or update tests for every behaviour change.
- Database changes need an Alembic migration (`alembic revision --autogenerate -m "..."`),
  reviewed by hand. `alembic check` must report no pending changes.
- Update `README.md`, `docs/` and `CHANGELOG.md` (under *Unreleased*) when
  behaviour or configuration changes.
- Write commit messages in the imperative mood ("Add Slack retries").

## Releasing (maintainers)

1. Update `CHANGELOG.md`, and the version in `backend/app/__init__.py`,
   `backend/pyproject.toml`, `frontend/package.json` and `.env.example` (`APIWATCH_VERSION`).
2. Tag: `git tag v0.2.0 && git push --tags`.
3. The *Docker images* workflow publishes `ghcr.io/ajay9345/apiwatch-backend` and
   `-frontend` as `0.2.0` and `0.2` (multi-arch, scanned with Trivy).
4. Create a GitHub release from the tag with the changelog entry.

## License

By contributing you agree that your contributions are licensed under the
AGPL-3.0, the project's license.

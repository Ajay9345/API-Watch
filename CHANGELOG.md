# Changelog

All notable changes to APIWatch are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-12

First public release.

### Added
- HTTP/HTTPS monitoring for GET, POST, PUT, PATCH, DELETE, HEAD and OPTIONS with
  intervals from 1 to 60 minutes, custom headers, request bodies, basic/bearer auth,
  expected status codes and ranges (`200`, `200-299`, `2xx`) and keyword assertions.
- Separate monitoring worker with database-driven scheduling (`FOR UPDATE SKIP LOCKED`
  plus leases), bounded concurrency, retries before alerting and no catch-up bursts
  after downtime.
- Incident management (open → acknowledged → resolved) with automatic recovery and
  duplicate prevention enforced by a database constraint.
- Response change detection with JSON normalisation, ignored fields, selected JSON
  paths and baseline reset. Response bodies are never stored.
- SSL/TLS certificate monitoring with configurable expiry alerts.
- Notifications via SMTP email, Telegram, Discord, Slack and signed generic webhooks,
  with retries, delivery history, rate limiting and deduplication.
- Dashboard, monitors, incidents, analytics (24h / 7d / 30d / 90d), notifications,
  settings and onboarding pages, with light and dark themes.
- Optional single-administrator authentication (Argon2id, database sessions, CSRF
  protection, login rate limiting).
- SSRF protection with DNS pinning and per-redirect validation.
- Encryption at rest for notification credentials and monitor secrets.
- Configurable history retention.
- Docker Compose deployment, multi-arch images on GHCR, GitHub Actions CI and
  container scanning.
- Project website (`website/`).

[Unreleased]: https://github.com/Ajay9345/API-Watch/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Ajay9345/API-Watch/releases/tag/v0.1.0

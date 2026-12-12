# Security policy

## Supported versions

Security fixes are released for the latest minor version. Always run the most
recent release (see [docs/upgrading.md](docs/upgrading.md)).

## Reporting a vulnerability

Please **do not** open a public issue. Report privately through
[GitHub security advisories](https://github.com/Ajay9345/API-Watch/security/advisories/new).
Include a description, affected version, reproduction steps and impact. You
should receive an acknowledgement within 7 days. Once a fix is released the
advisory is published and you are credited unless you prefer otherwise.

## Security design

A summary is below; the details are in [docs/security.md](docs/security.md).

- **SSRF protection.** Monitor and webhook URLs may not target loopback, private,
  link-local, CGNAT, multicast or cloud-metadata addresses. APIWatch resolves DNS
  itself, rejects the hostname if *any* resolved address is disallowed, and then
  connects to the exact IP it validated (keeping the hostname for `Host`, SNI and
  certificate verification). Redirects are followed by hand and every hop is
  validated again. Private ranges can be allowed explicitly for internal
  monitoring; metadata endpoints stay blocked.
- **Secrets.** Notification credentials, monitor headers, bodies and auth secrets
  are encrypted at rest (Fernet). Secrets are never returned by the API after they
  are saved and are never written to logs.
- **Authentication.** Optional single administrator. Argon2id password hashes,
  random session tokens stored hashed, `HttpOnly` + `SameSite=Lax` cookies
  (`Secure` behind HTTPS), CSRF tokens on every state-changing request, and
  login rate limiting.
- **Network exposure.** Only the web UI port is published. PostgreSQL sits on an
  internal Docker network without internet access. Containers run as non-root users.
- **No telemetry.** APIWatch makes no outbound requests other than the checks and
  notifications you configure.

## Known limitations

- With `AUTH_ENABLED=false` anyone who can reach the UI has full control.
- Rate limits are kept in memory per backend process.
- APIWatch does not terminate TLS itself. Put a reverse proxy with HTTPS in
  front of it (see [docs/deployment.md](docs/deployment.md)).
- You are responsible for operating-system updates, firewalls, backups and
  keeping APIWatch up to date on your server.

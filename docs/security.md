# Security

## Threat model

APIWatch is a single-tenant tool for one team. It assumes that whoever holds
the administrator login is trusted. It is designed to protect:

- **your network** from being probed through APIWatch (SSRF),
- **stored credentials** (encrypted at rest, never sent back to the browser),
- **the installation** from unauthenticated access (when `AUTH_ENABLED=true`).

## SSRF protection

User-supplied URLs (monitors and webhooks) go through `app/security/ssrf.py`
and `app/monitoring/http.py`:

1. Only `http` and `https`. URLs with embedded credentials are rejected.
2. `localhost`, `*.localhost` and metadata hostnames are rejected.
3. APIWatch resolves the hostname itself. **Every** returned address must be
   public, so a name returning both a public and a private IP is rejected.
   IPv4-mapped, 6to4, Teredo and NAT64 IPv6 forms are unwrapped and checked
   as IPv4.
4. The request is sent to the **validated IP**, with the original hostname in
   the `Host` header and as TLS SNI. Certificates are still verified against
   the hostname. Because no second DNS lookup happens, DNS rebinding cannot
   redirect the connection.
5. Redirects are followed by hand. Every hop repeats steps 1–4, and
   `Authorization`/`Cookie` headers are dropped when the host changes.
6. A new connection is used per hop, so a connection opened for one host is
   never reused for another.

Blocked: loopback, RFC 1918 private ranges, link-local (including
`169.254.169.254`), CGNAT `100.64.0.0/10`, unique-local IPv6, multicast,
reserved and unspecified addresses. With the default policy, Docker service
names (`postgres`, `backend`) resolve to private addresses and are blocked too.

### Monitoring internal services

To monitor services on a private network, allow only the ranges you need:

```dotenv
ALLOWED_PRIVATE_CIDRS=10.20.0.0/16,192.168.1.50/32
```

`ALLOW_PRIVATE_NETWORKS=true` allows every private range. Avoid it: it also
allows reaching the APIWatch database and API containers. Metadata endpoints
stay blocked under every setting. Anyone who can create monitors can then
probe the allowed ranges, so only allow what you need.

## Secrets

- Notification credentials, monitor header values, request bodies and auth
  secrets are encrypted with Fernet (AES-128-CBC + HMAC-SHA256) using
  `ENCRYPTION_KEY`, or a generated key stored in the `apiwatch-data` volume.
- After saving, the API returns only whether a secret is set. Sensitive header
  values come back as `********`, and webhook URLs show only their host.
- Error messages are sanitised (URL credentials, tokens in query strings and
  Telegram bot tokens are masked). httpx request logging is disabled.
- Response bodies are never stored. Change detection stores a SHA-256
  fingerprint, plus the values of JSON paths you explicitly select.

## Authentication

- Single administrator. No public registration.
- Passwords: Argon2id (argon2-cffi defaults), minimum 12 characters.
- Sessions: 256-bit random tokens, stored as SHA-256 hashes, `HttpOnly`,
  `SameSite=Lax`, `Secure` over HTTPS; lifetime `SESSION_TTL_HOURS`.
- CSRF: every POST/PUT/DELETE must send the per-session token in `X-CSRF-Token`.
- Login, setup and password-change attempts are rate limited per IP and per
  username. Unknown usernames take the same time as wrong passwords.
- Changing the password signs out every other session.
- The first administrator comes from `ADMIN_USERNAME`/`ADMIN_PASSWORD`, or from a
  one-time setup token printed in the backend logs, so nobody can claim a fresh
  public instance before you do.

### Resetting the administrator password

```bash
docker compose exec -it backend python -m app.cli reset-password admin
```

## HTTP hardening

- Security headers: CSP, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy.
- No CORS by default. The browser talks only to the frontend origin, which
  proxies `/api/*` internally.
- Request bodies are limited (`MAX_REQUEST_BODY_BYTES`) and validated by Pydantic.
- All database access goes through SQLAlchemy with bound parameters.
- Unhandled errors return a generic message. Stack traces appear only in logs.

## Containers

- Non-root users (UID 10001) in all APIWatch images.
- PostgreSQL is on an `internal: true` network with no published port.
- Only the frontend port is published.
- Pinned base images and dependencies, Dependabot updates and Trivy scans in CI.

## Limitations of self-hosting

- You are responsible for patching the host, Docker and APIWatch itself.
- Put APIWatch behind HTTPS. Without it, the session cookie and credentials
  travel in plain text.
- `AUTH_ENABLED=false` gives full control to anyone who can reach the port.
- Rate limits live in memory per process and reset on restart.
- The frontend CSP allows inline scripts (required by Next.js without nonces).
  React escapes all rendered data, and no user HTML is rendered.
- `X-Forwarded-For` is trusted for rate limiting. If clients can reach
  APIWatch without going through your proxy, they can spoof it.

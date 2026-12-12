# Notifications

Channels are configured on the **Notifications** page with your own provider
credentials. Each channel chooses:

- **Events:** monitor goes down, monitor recovers, slow response, response
  changed, SSL certificate expiring.
- **Scope:** all monitors, or only the monitors that select it in their settings.

Use **Send test** to confirm delivery. Results appear in the delivery history.

## Delivery behaviour

- Events are queued in PostgreSQL and delivered by the worker every few seconds.
- Temporary failures (network errors, HTTP 429/5xx, SMTP errors) are retried up
  to 5 times with exponential backoff (30 s, 60 s, 120 s, ...).
- Permanent failures (HTTP 4xx, bad SMTP credentials) are marked *failed*.
- **Deduplication:** each event has a key (e.g. `down:<incident id>`), and the same
  key is never sent twice to a channel.
- **Rate limiting:** at most `NOTIFICATION_RATE_LIMIT_PER_MINUTE` messages per
  channel per minute. Extra messages are delayed, not dropped.
- Disabled or deleted channels suppress pending messages.
- A failing provider never affects monitoring.

## Providers

### Email (SMTP)

| Field | Example |
|---|---|
| Host / port | `smtp.example.com` / `587` |
| Security | STARTTLS (587), SSL/TLS (465), or None (trusted networks only) |
| Username / password | Many providers require an app-specific password |
| From / recipients | `apiwatch@example.com` / `ops@example.com, oncall@example.com` |

Works with any SMTP service (your mail server, Postmark, SES SMTP, Mailgun, Fastmail, Gmail app passwords, ...).

### Telegram

1. Message [@BotFather](https://t.me/BotFather), run `/newbot`, and copy the token.
2. Add the bot to a group, or start a chat with it.
3. Find the chat ID: send a message, then open
   `https://api.telegram.org/bot<token>/getUpdates` and read `chat.id`
   (group IDs are negative).

### Discord

Channel settings → Integrations → Webhooks → New Webhook → Copy URL.

### Slack

Create an app at api.slack.com → *Incoming Webhooks* → add a webhook to a
channel → copy the `https://hooks.slack.com/services/...` URL.

### Generic webhook

APIWatch sends `POST` with `Content-Type: application/json`:

```json
{
  "title": "[Down] Payments API",
  "message": "Payments API is down: Unexpected status code. Unexpected HTTP status 503 (expected 200)",
  "event": "monitor_down",
  "monitor": { "id": 3, "name": "Payments API", "url": "https://api.example.com/health", "method": "GET", "status": "down" },
  "incident_id": 12,
  "status_code": 503,
  "response_time_ms": 41,
  "error": "Unexpected HTTP status 503 (expected 200)",
  "timestamp": "2026-12-12T10:15:03.120000+00:00"
}
```

Headers: `X-APIWatch-Event: <event>`. With a signing secret, also
`X-APIWatch-Signature: sha256=<hex HMAC-SHA256 of the raw body>`. Verify it:

```python
import hmac, hashlib
expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
assert hmac.compare_digest(expected, request.headers["X-APIWatch-Signature"])
```

Webhook URLs follow the same SSRF policy as monitors. To deliver to an
internal service, allow its range with `ALLOWED_PRIVATE_CIDRS`.

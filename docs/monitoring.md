# Monitoring guide

## Creating a monitor

| Field | Notes |
|---|---|
| Name, tags | Free text. Tags help with searching and filtering. |
| Method, URL | GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS on `http://` or `https://`. |
| Interval | 1, 5, 10, 15, 30 or 60 minutes (the minimum is set by `MIN_INTERVAL_SECONDS`). |
| Timeout | 1 to `MAX_TIMEOUT_SECONDS` seconds (default 10). Covers DNS, connecting, redirects and reading the body. |
| Expected status codes | `200`, a list `200,204`, ranges `200-299`, or classes `2xx`. Default `200`. |
| Retries | How many extra failures to wait for before opening an incident (default 1). |
| Headers, body, auth | Values are encrypted. Basic auth and bearer tokens are added as `Authorization`. |
| Keyword | The body must contain (or must not contain) the text. The first 1 MB is checked. |
| Slow threshold | Responses slower than this mark the monitor **degraded** and can notify. |
| Change detection | See below. |
| Redirects, TLS, SSL expiry | Redirects are followed by default (each hop validated). TLS verification is on by default. |

## What counts as success

A check **passes** only if the request completes, the status code matches the
expected codes, and the keyword assertion (if any) passes. A `500 Internal Server
Error` is a failed check with category *Unexpected status*.

Failure categories: timeout, DNS failure, connection refused, connection error,
SSL/TLS error, unexpected status, invalid response, assertion failed, blocked
destination, too many redirects, unexpected error.

## Statuses

| Status | Meaning |
|---|---|
| **UP** | Latest check passed |
| **DEGRADED** | Passed, but slower than the slow threshold, or content changed from the baseline |
| **DOWN** | Failure confirmed (consecutive failures > retries) |
| **PENDING** | Not checked yet, or just resumed |
| **PAUSED** | Not being checked |

## Scheduling

The worker polls the database every `WORKER_POLL_INTERVAL` seconds for monitors
whose `next_check_at` has passed. It claims them with row locks and a lease, so
two workers never run the same check. After a failure that is not yet confirmed,
the monitor is re-checked after `RETRY_DELAY_SECONDS` (30 s), or the interval if
that is shorter. If the worker was down, each overdue monitor is checked **once**
and its schedule moves forward; missed runs are not replayed.

**Manual checks** ("Check now") run immediately from the API, are recorded and
update status and incidents, and do **not** change the schedule.

## Incidents

- The first confirmed failure opens an incident. Its type comes from the failure
  category (timeout, DNS failure, SSL failure, unexpected status, assertion
  failure, or endpoint unavailable).
- Later failures increment the same incident's failure count. A database
  constraint makes duplicate active incidents impossible.
- The next successful check resolves it automatically ("Recovered automatically").
- *Acknowledge* marks that someone is on it. *Resolve* closes it by hand; if the
  endpoint is still failing, a new incident opens on the next confirmed failure.
- Content changes open a separate *Response content changed* incident.

## Uptime calculation

```
uptime % = successful checks / all recorded checks in the period × 100
```

- Every recorded check counts: scheduled, retries and manual.
- Periods with no checks (before creation, while paused, while the worker is
  stopped) are **not** counted. Pausing neither raises nor lowers uptime.
- Degraded checks count as successful.
- Periods: last 24 hours, 7, 30 and 90 days, computed in PostgreSQL from
  stored results. Results older than the retention period are gone, so a 90-day
  view needs retention ≥ 90 days.

## Response change detection

1. Enable it on the monitor. The first successful response becomes the **baseline**.
2. Each later successful response is normalised and hashed (SHA-256):
   - **JSON:** keys sorted; *ignored fields* removed. A plain name such as
     `timestamp` is removed at any depth; a path such as `meta.generated_at` is
     removed only there.
   - **Selected JSON paths** (e.g. `version`, `data.items[0].price`): only these
     values are compared, and they are stored so the change can be shown
     (`price: 10 -> 12`).
   - **Other content:** whitespace is normalised.
3. A mismatch marks the check *changed*, makes the monitor *degraded*, opens one
   *Response content changed* incident and sends a *response changed*
   notification. If the response returns to the baseline, the incident resolves.
4. After an intended change, click **Reset baseline**. Editing the URL, method,
   body or comparison settings also resets it.

Responses with values that change on every request (timestamps, request IDs,
nonces) need those fields ignored, or specific paths selected. Otherwise every
check reports a change.

## SSL certificates

For HTTPS monitors (when enabled), the certificate is inspected at most every
`SSL_CHECK_INTERVAL_HOURS` and on manual checks: validity, expiry date, days
remaining, issuer and errors. An *SSL certificate expiring* notification is sent
once per certificate and threshold (default 30, 14, 7 and 3 days; set them on the
Settings page). An invalid certificate also fails the check, with an *SSL/TLS
failure* incident, unless TLS verification is turned off for the monitor.

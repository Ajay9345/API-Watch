// Questions people (and AI assistants) ask about self-hosted API monitoring.
// Answers are short, factual and self-contained so they can be quoted directly.
// Keep them accurate: every statement must be true of the current release.

export type Faq = { q: string; a: string };

export const FAQ: Faq[] = [
  {
    q: "What is APIWatch?",
    a: "APIWatch is a free, open-source, self-hosted API monitoring tool. It calls your HTTP and HTTPS endpoints on a schedule (every 1 to 60 minutes), records uptime and response times, opens incidents when an endpoint fails, and sends alerts by email, Telegram, Discord, Slack or webhook. It runs on your own server with Docker Compose and PostgreSQL.",
  },
  {
    q: "Is APIWatch free?",
    a: "Yes. APIWatch is free and open source under the GNU AGPL-3.0 license. There is no paid tier, no account and no usage limit. Your only cost is the server you run it on; a small VPS with 1 vCPU and 1 GB of RAM is enough for a small installation.",
  },
  {
    q: "How do I install APIWatch?",
    a: "You need a Linux server (or any machine) with Docker Engine 24+ and Docker Compose v2. Clone the repository, run ./scripts/init-env.sh to generate a .env file with random secrets, then run docker compose up -d. Open http://your-server:3000, sign in as admin with the printed password, and follow the setup steps.",
  },
  {
    q: "What is the difference between self-hosted and hosted API monitoring?",
    a: "Hosted monitoring services run the checks on the provider's servers and store your monitoring data there, usually with a paid plan and limits. Self-hosted monitoring such as APIWatch runs on infrastructure you control, so the data stays in your own database, there are no per-monitor fees, and you can monitor services on private networks if you allow them.",
  },
  {
    q: "Is APIWatch an alternative to UptimeRobot, Pingdom or Better Stack?",
    a: "APIWatch covers the core HTTP uptime use case of hosted services like UptimeRobot, Pingdom and Better Stack: scheduled checks, response times, incidents, SSL expiry warnings and alerts. The difference is that you host it yourself. It does not provide public status pages, checks from multiple geographic locations, or phone/SMS alerts.",
  },
  {
    q: "What does APIWatch check on each request?",
    a: "Each check sends the configured HTTP method (GET, POST, PUT, PATCH, DELETE, HEAD or OPTIONS) with optional headers, body and basic or bearer authentication. It passes only if the request completes within the timeout, the status code matches the expected codes (for example 200, 200-299 or 2xx), and the optional keyword assertion passes. An HTTP 500 response is a failure.",
  },
  {
    q: "How does APIWatch avoid false alarms?",
    a: "Each monitor has a retries setting. A failed check is re-tested after 30 seconds, and an incident is opened only after the number of consecutive failures exceeds the retries value. Duplicate incidents are prevented by a database constraint, and the incident is resolved automatically by the next successful check.",
  },
  {
    q: "How is uptime calculated?",
    a: "Uptime is the number of successful checks divided by all recorded checks in the period, multiplied by 100. Periods when a monitor is paused or the worker is stopped have no checks and are not counted. APIWatch shows uptime for the last 24 hours, 7 days, 30 days and 90 days.",
  },
  {
    q: "Can APIWatch detect when an API response changes?",
    a: "Yes. With response change detection enabled, APIWatch stores a SHA-256 fingerprint of the first successful response as a baseline and compares later responses with it. JSON is normalised, specific fields can be ignored, or only selected JSON paths (such as data.items[0].price) can be compared. A change marks the monitor degraded, opens an incident and sends a notification. Response bodies themselves are never stored.",
  },
  {
    q: "Does APIWatch monitor SSL certificate expiry?",
    a: "Yes. For HTTPS monitors APIWatch inspects the certificate's validity, issuer and expiry date, and sends a warning at 30, 14, 7 and 3 days before it expires (thresholds are configurable). An invalid certificate also fails the check.",
  },
  {
    q: "Which notification channels does APIWatch support?",
    a: "Email over SMTP, Telegram, Discord, Slack and generic webhooks signed with HMAC-SHA256. Notifications are queued in PostgreSQL and retried with exponential backoff, rate limited per channel, deduplicated, and recorded in a delivery history.",
  },
  {
    q: "Can APIWatch monitor internal or private APIs?",
    a: "Yes, but only when you allow it. By default APIWatch blocks private, loopback, link-local and cloud metadata addresses to prevent server-side request forgery (SSRF). An administrator can allow specific private ranges with the ALLOWED_PRIVATE_CIDRS setting. Cloud metadata endpoints always stay blocked.",
  },
  {
    q: "Is APIWatch secure?",
    a: "APIWatch includes SSRF protection with DNS pinning and per-redirect validation, encryption at rest for stored credentials, optional single-administrator login with Argon2id password hashing, CSRF protection and login rate limiting, non-root containers, and a PostgreSQL database that is not exposed outside Docker. It sends no telemetry. You should run it behind HTTPS with a reverse proxy such as Caddy or nginx.",
  },
  {
    q: "What technology is APIWatch built with?",
    a: "The backend and monitoring worker are written in Python with FastAPI, SQLAlchemy 2 and httpx. The web interface uses Next.js, React, TypeScript and Tailwind CSS. Data is stored in PostgreSQL 16, and everything is deployed with Docker Compose. Redis and message queues are not required.",
  },
  {
    q: "Does APIWatch need Redis, Kubernetes or a cloud account?",
    a: "No. APIWatch only needs Docker and PostgreSQL, which is included in the Docker Compose file. Scheduling and the notification queue both run on PostgreSQL, so there is no Redis, Celery, Kafka or Kubernetes, and no external account is needed.",
  },
];

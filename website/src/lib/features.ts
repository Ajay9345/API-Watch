import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Clock,
  Diff,
  Gauge,
  Lock,
  Server,
  ShieldCheck,
} from "lucide-react";

export const FEATURES = [
  {
    icon: Activity,
    title: "API uptime monitoring",
    short: "Scheduled HTTP checks every 1 to 60 minutes, from a worker that runs whether or not anyone has the dashboard open.",
    points: ["GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS", "Custom headers, request bodies, basic and bearer auth", "Retries before alerting, so one blip doesn't wake anyone up"],
  },
  {
    icon: Gauge,
    title: "Response-time monitoring",
    short: "Every check records latency. Set a slow threshold and APIWatch marks the endpoint degraded and tells you.",
    points: ["Average, min, max and p95 per endpoint", "Slow-response notifications", "Charts over 24 hours to 90 days"],
  },
  {
    icon: Clock,
    title: "HTTP status tracking",
    short: "A 500 is a failure, not an answer. You decide what success means.",
    points: ["Expected codes, lists and ranges: 200, 200-299, 2xx", "Keyword must / must not appear in the body", "Every failure is categorised: DNS, timeout, TLS, refused…"],
  },
  {
    icon: AlertTriangle,
    title: "Incident management",
    short: "Confirmed failures open an incident. Recovery closes it. Repeated failures never create duplicates.",
    points: ["Open → acknowledged → resolved", "Duration, failed-check count and the checks in between", "Automatic recovery detection"],
  },
  {
    icon: Diff,
    title: "Response-change detection",
    short: "Find out when an API starts returning something different, without storing the responses.",
    points: ["JSON-aware fingerprints with ignored fields", "Watch specific paths like data.items[0].price", "Resettable baseline"],
  },
  {
    icon: ShieldCheck,
    title: "SSL expiry monitoring",
    short: "Certificate validity, issuer and expiry for every HTTPS endpoint, with warnings well before it lapses.",
    points: ["Alerts at 30, 14, 7 and 3 days (configurable)", "Chain and hostname verification errors", "TLS verification on by default"],
  },
  {
    icon: Bell,
    title: "Notifications",
    short: "Your providers, your credentials. Nothing is routed through anyone else's servers.",
    points: ["Email (SMTP), Telegram, Discord, Slack", "Generic webhooks signed with HMAC-SHA256", "Retries, rate limits, deduplication and delivery history"],
  },
  {
    icon: BarChart3,
    title: "Historical analytics",
    short: "Uptime and latency trends computed in PostgreSQL from the checks that actually ran.",
    points: ["24h, 7d, 30d and 90d views", "Failure distribution by cause", "Endpoint comparison"],
  },
  {
    icon: Server,
    title: "Self-hosted deployment",
    short: "One Docker Compose file: frontend, API, worker and PostgreSQL. Runs on a small VPS.",
    points: ["No Redis, no queue, no Kubernetes", "Health checks, restart policies, persistent volumes", "Versioned images on GitHub Container Registry"],
  },
  {
    icon: Lock,
    title: "Privacy and data ownership",
    short: "No account, no telemetry, no external dependency on the people who wrote it.",
    points: ["All data stays in your database", "Secrets encrypted at rest", "SSRF protection against probing your own network"],
  },
];

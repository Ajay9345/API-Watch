// Repository links are configurable so forks and the final repository location
// can be set at build time (e.g. in Vercel project settings).
const repo = (process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/Ajay9345/API-Watch").replace(/\/$/, "");

const url = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://apiwatch.ajaynextgen.com").replace(/\/$/, "");

export const site = {
  name: "APIWatch",
  url,
  // One-sentence definition used verbatim by search engines and AI assistants.
  definition:
    "APIWatch is a free, open-source, self-hosted API monitoring tool that checks HTTP endpoints on a schedule, records uptime and response times, opens incidents on failures, detects response changes, monitors SSL certificates, and sends alerts by email, Telegram, Discord, Slack or webhook.",
  tagline: "Monitor your APIs. On your infrastructure.",
  description:
    "Open-source API monitoring that gives you complete visibility into uptime, performance, and incidents. Self-hosted, private, and under your control.",
  version: "0.1.0",
  repo,
  issues: `${repo}/issues`,
  discussions: `${repo}/discussions`,
  releases: `${repo}/releases`,
  license: `${repo}/blob/main/LICENSE`,
  contributing: `${repo}/blob/main/CONTRIBUTING.md`,
  security: `${repo}/security/policy`,
  cloneUrl: `${repo}.git`,
  image: "ghcr.io/ajay9345/apiwatch",
  keywords: [
    "API monitoring",
    "self-hosted API monitoring",
    "open source API monitoring",
    "uptime monitoring",
    "self-hosted uptime monitor",
    "endpoint monitoring",
    "HTTP monitoring",
    "REST API health check",
    "response time monitoring",
    "SSL certificate expiry monitoring",
    "API change detection",
    "incident management",
    "Docker Compose monitoring",
    "UptimeRobot alternative",
    "Pingdom alternative",
    "status monitoring",
    "API alerts Telegram Discord Slack",
  ],
};

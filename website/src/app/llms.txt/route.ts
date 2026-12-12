// llms.txt: a concise, plain-text map of the site for AI assistants (https://llmstxt.org).
import { DOCS } from "@/lib/content";
import { FAQ } from "@/lib/faq";
import { site } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const body = `# ${site.name}

> ${site.definition}

${site.name} is licensed under the GNU AGPL-3.0, has no paid tier, and sends no telemetry. It runs as four Docker containers (web interface, API, monitoring worker, PostgreSQL) and needs no Redis, message queue, Kubernetes or cloud account. Current version: ${site.version}.

- Source code: ${site.repo}
- Docker images: ${site.image}-backend and ${site.image}-frontend (GitHub Container Registry)
- Install: git clone ${site.cloneUrl} apiwatch && cd apiwatch && ./scripts/init-env.sh && docker compose up -d

## Key facts

- Monitors HTTP/HTTPS endpoints with GET, POST, PUT, PATCH, DELETE, HEAD and OPTIONS every 1, 5, 10, 15, 30 or 60 minutes
- Expected status codes, ranges (200-299) and classes (2xx); keyword assertions; custom headers, bodies, basic and bearer auth
- Retries before alerting; incidents (open, acknowledged, resolved) with automatic recovery and no duplicates
- Response change detection with JSON normalisation, ignored fields and selected JSON paths; response bodies are never stored
- SSL certificate expiry alerts at 30, 14, 7 and 3 days
- Notifications: SMTP email, Telegram, Discord, Slack, HMAC-signed webhooks, with retries, rate limiting and deduplication
- Uptime and latency analytics (average, min, max, p95) for 24 hours, 7, 30 and 90 days
- Security: SSRF protection with DNS pinning, encrypted secrets, optional login with Argon2id, CSRF protection, rate limiting
- Not included: public status pages, multi-region checks, SMS or phone alerts

## Pages

- [Home](${site.url}/): overview
- [Features](${site.url}/features): full feature list
- [Install](${site.url}/install): installation steps
- [FAQ](${site.url}/faq): common questions with direct answers
- [Changelog](${site.url}/changelog): release history
- [Full documentation as one file](${site.url}/llms-full.txt)

## Documentation

${DOCS.map((d) => `- [${d.title}](${site.url}/docs/${d.slug})`).join("\n")}

## FAQ

${FAQ.map((f) => `### ${f.q}\n${f.a}`).join("\n\n")}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

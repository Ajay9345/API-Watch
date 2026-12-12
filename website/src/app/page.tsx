import Link from "next/link";
import { ArrowRight, Check, Github } from "lucide-react";
import { ButtonLink, Screenshot, Terminal } from "@/components/ui";
import { FEATURES } from "@/lib/features";
import { site } from "@/lib/site";
import { FAQ } from "@/lib/faq";
import { FaqList, faqLd } from "@/components/faq-list";
import { JsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "APIWatch: Open-Source Self-Hosted API Monitoring",
  description:
    "Free, open-source API and uptime monitoring you host yourself. Scheduled HTTP checks, response times, incidents, response-change detection, SSL expiry alerts and notifications via email, Telegram, Discord, Slack and webhooks. Docker Compose + PostgreSQL.",
  path: "/",
});

const HOME_FAQ = FAQ.slice(0, 6);

const SOFTWARE_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "@id": `${site.url}/#software`,
  name: site.name,
  description: site.definition,
  url: site.url,
  applicationCategory: "DeveloperApplication",
  applicationSubCategory: "API monitoring",
  operatingSystem: "Linux, macOS, Windows (Docker)",
  softwareVersion: site.version,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  downloadUrl: site.releases,
  installUrl: `${site.url}/install`,
  screenshot: `${site.url}/screenshots/dashboard-light.png`,
  image: `${site.url}/og.png`,
  featureList: [
    "Scheduled HTTP/HTTPS API checks every 1 to 60 minutes",
    "Response time tracking with average, min, max and p95",
    "Incident management with automatic recovery",
    "Response change detection for JSON APIs",
    "SSL certificate expiry monitoring",
    "Alerts via email, Telegram, Discord, Slack and webhooks",
    "Uptime analytics for 24 hours, 7, 30 and 90 days",
    "SSRF protection and encrypted credentials",
  ],
  publisher: { "@id": `${site.url}/#org` },
};

const SOURCE_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: site.name,
  codeRepository: site.repo,
  programmingLanguage: ["Python", "TypeScript"],
  runtimePlatform: "Docker",
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  targetProduct: { "@id": `${site.url}/#software` },
};

export default function Home() {
  return (
    <>
      <JsonLd data={[SOFTWARE_LD, SOURCE_LD, faqLd(HOME_FAQ)]} />
      <section className="relative overflow-hidden border-b">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.5] [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]"
        />
        <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-20 sm:pt-28">
          <a href={site.releases} className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-fg hover:text-fg">
            <span className="h-1.5 w-1.5 rounded-full bg-up" /> v{site.version}: first public release <ArrowRight className="h-3 w-3" />
          </a>
          <h1 className="mt-6 max-w-3xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Monitor your APIs.
            <br />
            <span className="text-muted-fg">On your infrastructure.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-fg">{site.description} A free, self-hosted alternative to hosted uptime monitoring services.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/install">Get APIWatch <ArrowRight className="h-4 w-4" /></ButtonLink>
            <ButtonLink href={site.repo} variant="secondary"><Github className="h-4 w-4" /> View on GitHub</ButtonLink>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-fg">
            {["AGPL-3.0", "No account or telemetry", "Docker Compose", "PostgreSQL"].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-up" /> {t}</li>
            ))}
          </ul>
          <div className="mt-14">
            <Screenshot name="dashboard" alt="The APIWatch overview dashboard" priority />
            <p className="mt-3 text-center text-xs text-muted-fg">The real APIWatch dashboard, monitoring a test environment.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight">Everything you need to know when an API breaks</h2>
          <p className="mt-3 text-muted-fg">Checks, incidents, analytics and alerts in one small self-hosted service.</p>
        </div>
        <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.slice(0, 9).map(({ icon: Icon, title, short }) => (
            <div key={title} className="bg-card p-6">
              <Icon className="h-5 w-5 text-brand" />
              <h3 className="mt-4 font-medium">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-fg">{short}</p>
            </div>
          ))}
        </div>
        <Link href="/features" className="mt-6 inline-flex items-center gap-1 text-sm text-brand hover:underline">
          All features <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      <section className="border-y bg-muted/40">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Up and running in a few minutes</h2>
            <p className="mt-3 text-muted-fg">
              You need a server with Docker. Nothing else gets installed: no Python, no Node.js, no database on the host.
              The setup wizard walks you through your first monitor and alerts.
            </p>
            <ol className="mt-6 space-y-3 text-sm">
              {["Clone the repository", "Generate a .env with random secrets", "Start the stack with Docker Compose", "Open the dashboard and add your first endpoint"].map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-card font-mono text-xs">{i + 1}</span>
                  <span className="pt-0.5">{s}</span>
                </li>
              ))}
            </ol>
            <div className="mt-8"><ButtonLink href="/install" variant="secondary">Installation guide <ArrowRight className="h-4 w-4" /></ButtonLink></div>
          </div>
          <Terminal
            title="your-server"
            lines={[
              `git clone ${site.cloneUrl} apiwatch`,
              "cd apiwatch",
              "./scripts/init-env.sh",
              "docker compose up -d",
              { comment: "open http://your-server:3000" },
            ]}
          />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="grid gap-12 lg:grid-cols-2">
          <Screenshot name="monitor" alt="Monitor detail page with response-time chart and check history" />
          <div className="flex flex-col justify-center">
            <h2 className="text-3xl font-semibold tracking-tight">Your data never leaves your server</h2>
            <p className="mt-3 text-muted-fg">
              APIWatch has no hosted service behind it. It makes no requests except the checks and notifications you configure.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {[
                "Notification credentials and API secrets are encrypted at rest and never shown again after saving",
                "Monitored URLs can't be pointed at your private network or cloud metadata endpoints",
                "Optional login with Argon2id password hashing, CSRF protection and rate limiting",
                "PostgreSQL is never exposed outside Docker",
              ].map((t) => (
                <li key={t} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-up" /> {t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-20" aria-labelledby="faq">
        <h2 id="faq" className="text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
        <p className="mt-3 text-muted-fg">Quick answers about self-hosted API monitoring with APIWatch.</p>
        <div className="mt-8"><FaqList items={HOME_FAQ} /></div>
        <Link href="/faq" className="mt-6 inline-flex items-center gap-1 text-sm text-brand hover:underline">
          All questions <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      <section className="mx-auto max-w-6xl px-5">
        <div className="rounded-2xl border bg-card px-6 py-14 text-center sm:px-12">
          <h2 className="text-3xl font-semibold tracking-tight">Free, open source, and yours to run</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-fg">
            APIWatch is AGPL-3.0 licensed. Read the code, run it anywhere, and help shape what comes next.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/install">Get APIWatch</ButtonLink>
            <ButtonLink href="/github" variant="secondary">Contribute</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}

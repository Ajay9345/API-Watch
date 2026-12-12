import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { PageIntro, Terminal } from "@/components/ui";
import { site } from "@/lib/site";

export const metadata = pageMeta({
  title: "Install: Self-Host API Monitoring with Docker Compose",
  description:
    "Install APIWatch on any Linux server or VPS in minutes: clone the repository, generate secrets with one script and start it with docker compose up -d. Includes HTTPS setup with Caddy.",
  path: "/install",
});

const REQUIREMENTS = [
  ["Server", "Any Linux VPS, home server or VM (macOS and Windows with Docker Desktop work for trying it out)"],
  ["Docker", "Docker Engine 24+ with the Compose v2 plugin"],
  ["Resources", "1 vCPU and 1 GB RAM for a small installation"],
  ["Network", "Outbound access to the APIs you monitor. A domain is optional but recommended for HTTPS"],
];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t py-10 md:grid-cols-[220px_1fr]">
      <div>
        <p className="font-mono text-xs text-muted-fg">Step {n}</p>
        <h2 className="mt-1 text-lg font-semibold">{title}</h2>
      </div>
      <div className="min-w-0 space-y-4 text-sm leading-relaxed text-muted-fg">{children}</div>
    </section>
  );
}

export default function InstallPage() {
  return (
    <>
      <PageIntro eyebrow="Installation" title="Install APIWatch on your server">
        One repository, one command to configure, one command to start. Docker is all you need on the host.
      </PageIntro>
      <div className="mx-auto max-w-6xl px-5">
        <div className="mb-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
          {REQUIREMENTS.map(([k, v]) => (
            <div key={k} className="bg-card p-5">
              <p className="text-sm font-medium">{k}</p>
              <p className="mt-1 text-sm text-muted-fg">{v}</p>
            </div>
          ))}
        </div>

        <Step n={1} title="Install Docker">
          <p>Skip this if Docker is already installed. On Ubuntu or Debian:</p>
          <Terminal lines={["curl -fsSL https://get.docker.com | sh", "sudo usermod -aG docker $USER", { comment: "log out and back in" }]} />
        </Step>
        <Step n={2} title="Download APIWatch">
          <Terminal lines={[`git clone ${site.cloneUrl} apiwatch`, "cd apiwatch"]} />
          <p>For production, check out a release tag (for example <code className="rounded bg-muted px-1">git checkout v{site.version}</code>).</p>
        </Step>
        <Step n={3} title="Configure">
          <p>
            This writes a <code className="rounded bg-muted px-1">.env</code> file with a random database password, encryption key and
            administrator password, and prints the password once.
          </p>
          <Terminal lines={["./scripts/init-env.sh"]} />
          <p>
            Prefer doing it by hand? Copy <code className="rounded bg-muted px-1">.env.example</code> to <code className="rounded bg-muted px-1">.env</code> and set{" "}
            <code className="rounded bg-muted px-1">POSTGRES_PASSWORD</code>. Every option is described in the{" "}
            <Link href="/docs/configuration" className="text-brand hover:underline">configuration reference</Link>.
          </p>
        </Step>
        <Step n={4} title="Start">
          <Terminal lines={["docker compose up -d", "docker compose ps", { comment: "all services should report (healthy)" }]} />
          <p>Database migrations run automatically. Only the web interface port (3000 by default) is published.</p>
        </Step>
        <Step n={5} title="Open the dashboard">
          <p>
            Visit <code className="rounded bg-muted px-1">http://your-server:3000</code>, sign in as <code className="rounded bg-muted px-1">admin</code> and follow
            the setup: create your first monitor and, optionally, a notification channel.
          </p>
        </Step>
        <Step n={6} title="Add HTTPS">
          <p>Put a reverse proxy in front. With Caddy, certificates are obtained and renewed automatically:</p>
          <pre className="overflow-x-auto rounded-lg border bg-card p-4 font-mono text-[13px] text-fg">{`apiwatch.example.com {
    reverse_proxy 127.0.0.1:3000
}`}</pre>
          <p>
            Then set <code className="rounded bg-muted px-1">APIWATCH_BIND=127.0.0.1</code> and <code className="rounded bg-muted px-1">COOKIE_SECURE=true</code> in{" "}
            <code className="rounded bg-muted px-1">.env</code>. nginx and Traefik examples are in the{" "}
            <Link href="/docs/deployment" className="text-brand hover:underline">deployment guide</Link>.
          </p>
        </Step>
        <section className="grid gap-4 border-t py-10 md:grid-cols-3">
          {[
            ["/docs/backup-restore", "Backups", "Back up the database and your encryption key."],
            ["/docs/upgrading", "Upgrading", "Move to a new release safely."],
            ["/docs/troubleshooting", "Troubleshooting", "Fixes for common problems."],
          ].map(([href, t, d]) => (
            <Link key={href} href={href} className="rounded-xl border bg-card p-5 hover:bg-muted">
              <p className="font-medium">{t}</p>
              <p className="mt-1 text-sm text-muted-fg">{d}</p>
            </Link>
          ))}
        </section>
      </div>
    </>
  );
}

import { pageMeta } from "@/lib/seo";
import { Bug, GitPullRequest, MessagesSquare, Scale, ShieldAlert, Tag } from "lucide-react";
import { ButtonLink, PageIntro, Terminal } from "@/components/ui";
import { site } from "@/lib/site";

export const metadata = pageMeta({
  title: "Open Source on GitHub",
  description:
    "APIWatch is open source under the AGPL-3.0. Browse the code on GitHub, report issues, join discussions, contribute pull requests and download versioned Docker images.",
  path: "/github",
});

const LINKS = [
  { icon: Bug, title: "Report a bug", text: "Something not working as documented? Open an issue with steps to reproduce.", href: site.issues },
  { icon: MessagesSquare, title: "Ask or suggest", text: "Questions, ideas and show-and-tell in GitHub Discussions.", href: site.discussions },
  { icon: GitPullRequest, title: "Contribute code", text: "Read the contributing guide, then open a pull request.", href: site.contributing },
  { icon: ShieldAlert, title: "Report a vulnerability", text: "Privately, through GitHub security advisories. Please don't open a public issue.", href: site.security },
  { icon: Tag, title: "Releases", text: "Versioned releases and Docker images on GitHub Container Registry.", href: site.releases },
  { icon: Scale, title: "License", text: "AGPL-3.0. Use, modify and self-host freely; share changes if you offer it as a service.", href: site.license },
];

export default function GithubPage() {
  return (
    <>
      <PageIntro eyebrow="Open source" title="Built in the open">
        APIWatch is developed on GitHub under the AGPL-3.0. The code, issues, roadmap discussions and releases are all public.
      </PageIntro>
      <div className="mx-auto max-w-6xl px-5">
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={site.repo}>View the repository</ButtonLink>
          <ButtonLink href={site.issues} variant="secondary">Browse issues</ButtonLink>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LINKS.map(({ icon: Icon, title, text, href }) => (
            <a key={title} href={href} className="rounded-xl border bg-card p-6 hover:bg-muted">
              <Icon className="h-5 w-5 text-brand" />
              <p className="mt-4 font-medium">{title}</p>
              <p className="mt-1.5 text-sm text-muted-fg">{text}</p>
            </a>
          ))}
        </div>
        <section className="mt-16 grid items-start gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Run it from source</h2>
            <p className="mt-3 text-muted-fg">
              The backend is Python (FastAPI, SQLAlchemy), the interface is Next.js and TypeScript, and the only infrastructure is PostgreSQL.
              The development guide covers running each part and the test suites.
            </p>
          </div>
          <Terminal
            lines={[
              `git clone ${site.cloneUrl} apiwatch && cd apiwatch`,
              "docker compose -f docker-compose.dev.yml up -d",
              { comment: "backend: see docs/development.md" },
              "cd frontend && npm ci && npm run dev",
            ]}
          />
        </section>
      </div>
    </>
  );
}

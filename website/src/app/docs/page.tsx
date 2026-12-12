import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { PageIntro } from "@/components/ui";
import { DOCS } from "@/lib/content";

export const metadata = pageMeta({
  title: "Documentation",
  description:
    "APIWatch documentation: installation, configuration and environment variables, production deployment with HTTPS, monitoring guide, notifications, security, backups, upgrades and troubleshooting.",
  path: "/docs",
});

export default function DocsIndex() {
  const groups = [...new Set(DOCS.map((d) => d.group))];
  return (
    <>
      <PageIntro eyebrow="Documentation" title="APIWatch documentation">
        The same guides that ship in the repository&apos;s <code className="rounded bg-muted px-1 text-base">docs/</code> folder.
      </PageIntro>
      <div className="mx-auto max-w-6xl space-y-10 px-5">
        {groups.map((g) => (
          <section key={g}>
            <h2 className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-fg">{g}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DOCS.filter((d) => d.group === g).map((d) => (
                <Link key={d.slug} href={`/docs/${d.slug}`} className="rounded-xl border bg-card p-5 hover:bg-muted">
                  <p className="font-medium">{d.title}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

import { pageMeta } from "@/lib/seo";
import { PageIntro } from "@/components/ui";
import { loadChangelog } from "@/lib/content";
import { site } from "@/lib/site";

export const metadata = pageMeta({
  title: "Changelog",
  description:
    "Release history of APIWatch, the open-source self-hosted API monitoring tool: new features, fixes and upgrade notes for every version.",
  path: "/changelog",
});

export default function ChangelogPage() {
  const { html } = loadChangelog();
  return (
    <>
      <PageIntro eyebrow="Changelog" title="What's new in APIWatch">
        Every release, from the repository&apos;s <code className="rounded bg-muted px-1 text-base">CHANGELOG.md</code>. Release
        artifacts are on <a href={site.releases} className="text-brand hover:underline">GitHub Releases</a>.
      </PageIntro>
      <div className="mx-auto max-w-3xl px-5">
        <div className="prose prose-docs max-w-none" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </>
  );
}

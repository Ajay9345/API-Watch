import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsNav } from "@/components/docs-nav";
import { DOCS, loadDoc } from "@/lib/content";
import { site } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: DOCS.find((d) => d.slug === slug)?.title ?? "Docs" };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = loadDoc(slug);
  if (!doc) notFound();
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 lg:grid-cols-[200px_minmax(0,1fr)_180px]">
      <aside className="hidden lg:block"><div className="sticky top-20"><DocsNav active={slug} /></div></aside>
      <article className="min-w-0">
        <p className="font-mono text-xs uppercase tracking-widest text-brand">{doc.group}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{doc.title}</h1>
        {/* Content is the project's own Markdown, rendered at build time. */}
        <div className="prose prose-docs mt-8 max-w-none" dangerouslySetInnerHTML={{ __html: doc.html }} />
        <p className="mt-12 border-t pt-4 text-sm text-muted-fg">
          <a className="hover:text-fg" href={`${site.repo}/edit/main/${doc.file}`}>Edit this page on GitHub</a>
        </p>
      </article>
      <aside className="hidden lg:block">
        {doc.headings.length ? (
          <div className="sticky top-20 text-sm">
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-fg">On this page</p>
            <ul className="space-y-1.5">
              {doc.headings.map((h) => (
                <li key={h.id}><a href={`#${h.id}`} className="text-muted-fg hover:text-fg">{h.text}</a></li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

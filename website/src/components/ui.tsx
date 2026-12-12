import Link from "next/link";

export function Terminal({ lines, title = "terminal" }: { lines: (string | { comment: string })[]; title?: string }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card text-left shadow-sm">
      <div className="flex items-center gap-1.5 border-b px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="ml-2 font-mono text-[11px] text-muted-fg">{title}</span>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-6">
        {lines.map((l, i) =>
          typeof l === "string" ? (
            <div key={i}><span className="select-none text-muted-fg">$ </span>{l}</div>
          ) : (
            <div key={i} className="text-muted-fg"># {l.comment}</div>
          ),
        )}
      </pre>
    </div>
  );
}

export function Screenshot({ name, alt, priority }: { name: string; alt: string; priority?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-[0_20px_60px_-25px_rgba(0,0,0,0.35)]">
      <div className="flex items-center gap-1.5 border-b bg-muted/50 px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="mx-auto rounded bg-bg px-3 py-0.5 font-mono text-[11px] text-muted-fg">apiwatch.your-server.com</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/screenshots/${name}-light.png`} alt={alt} width={1440} height={900} className="block h-auto w-full dark:hidden" loading={priority ? "eager" : "lazy"} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/screenshots/${name}-dark.png`} alt={alt} width={1440} height={900} className="hidden h-auto w-full dark:block" loading={priority ? "eager" : "lazy"} />
    </div>
  );
}

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-16">
      <p className="font-mono text-xs uppercase tracking-widest text-brand">{eyebrow}</p>
      <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      {children ? <div className="mt-4 max-w-2xl text-lg text-muted-fg">{children}</div> : null}
    </div>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: React.ReactNode; variant?: "primary" | "secondary" }) {
  const cls =
    variant === "primary"
      ? "bg-fg text-bg hover:opacity-90"
      : "border bg-card hover:bg-muted";
  const external = href.startsWith("http");
  return external ? (
    <a href={href} className={`inline-flex h-10 items-center gap-2 rounded-md px-5 text-sm font-medium ${cls}`}>{children}</a>
  ) : (
    <Link href={href} className={`inline-flex h-10 items-center gap-2 rounded-md px-5 text-sm font-medium ${cls}`}>{children}</Link>
  );
}

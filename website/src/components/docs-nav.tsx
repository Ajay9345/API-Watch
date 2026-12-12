import Link from "next/link";
import { DOCS } from "@/lib/content";

export function DocsNav({ active }: { active?: string }) {
  const groups = [...new Set(DOCS.map((d) => d.group))];
  return (
    <nav aria-label="Documentation" className="space-y-6 text-sm">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-fg">{g}</p>
          <ul className="space-y-0.5">
            {DOCS.filter((d) => d.group === g).map((d) => (
              <li key={d.slug}>
                <Link
                  href={`/docs/${d.slug}`}
                  className={`block rounded-md px-2 py-1.5 ${active === d.slug ? "bg-muted font-medium text-fg" : "text-muted-fg hover:text-fg"}`}
                >
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

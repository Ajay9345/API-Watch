import type { Faq } from "@/lib/faq";

/** Visible FAQ. Uses native <details> so it works without JavaScript and the text is always in the HTML. */
export function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="divide-y rounded-xl border bg-card">
      {items.map((f) => (
        <details key={f.q} className="group px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-6 font-medium">
            <h3 className="text-base">{f.q}</h3>
            <span aria-hidden className="mt-0.5 text-muted-fg transition group-open:rotate-45">+</span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-muted-fg">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function faqLd(items: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

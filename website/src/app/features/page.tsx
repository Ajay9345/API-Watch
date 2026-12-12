import { pageMeta } from "@/lib/seo";
import { Check } from "lucide-react";
import { PageIntro, Screenshot } from "@/components/ui";
import { FEATURES } from "@/lib/features";

export const metadata = pageMeta({
  title: "Features: API Uptime, Response Time, Incidents, SSL & Alerts",
  description:
    "APIWatch features: scheduled HTTP API checks, response-time monitoring, status code and keyword assertions, incident management, JSON response-change detection, SSL expiry alerts, notifications and uptime analytics, all self-hosted.",
  path: "/features",
});

export default function FeaturesPage() {
  return (
    <>
      <PageIntro eyebrow="Features" title="A complete monitoring toolkit, without the SaaS">
        Everything here runs inside your own Docker installation. The screenshots below are from the application itself.
      </PageIntro>
      <div className="mx-auto max-w-6xl space-y-4 px-5">
        {FEATURES.map(({ icon: Icon, title, short, points }) => (
          <section key={title} className="grid gap-6 rounded-xl border bg-card p-6 md:grid-cols-[1fr_1.2fr] md:p-8">
            <div>
              <Icon className="h-5 w-5 text-brand" />
              <h2 className="mt-3 text-xl font-semibold tracking-tight">{title}</h2>
              <p className="mt-2 text-muted-fg">{short}</p>
            </div>
            <ul className="space-y-2.5 self-center text-sm">
              {points.map((p) => (
                <li key={p} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-up" /> {p}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mx-auto mt-16 grid max-w-6xl gap-6 px-5 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-sm font-medium text-muted-fg">Incidents</h2>
          <Screenshot name="incidents" alt="Incident list" />
        </div>
        <div>
          <h2 className="mb-3 text-sm font-medium text-muted-fg">Analytics</h2>
          <Screenshot name="analytics" alt="Analytics page" />
        </div>
      </div>
    </>
  );
}

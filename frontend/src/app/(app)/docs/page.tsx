import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const sections = [
  {
    title: "How checks work",
    body: [
      "The monitoring worker runs as its own container and checks every enabled monitor on its interval, whether or not the dashboard is open.",
      "A check passes only when the HTTP status matches the expected codes and every assertion (keyword, etc.) passes. A 500 response is a failed check, not a successful one.",
      "Response time is measured from sending the request until the body is read (up to 1 MB), including redirects.",
    ],
  },
  {
    title: "Statuses",
    body: [
      "UP — the latest check passed. DEGRADED — it passed, but was slower than the slow threshold or the content changed from the baseline.",
      "DOWN — failures were confirmed after the configured retries. PENDING — not checked yet (or recently resumed). PAUSED — checks are stopped.",
    ],
  },
  {
    title: "Retries and incidents",
    body: [
      "With retries = 1, the first failure is re-checked after 30 seconds. Only a second consecutive failure opens an incident and sends a 'down' notification.",
      "Further failures update the same incident; no duplicates are created. The first successful check resolves it automatically and sends a 'recovered' notification.",
      "You can acknowledge an incident to show someone is working on it, or resolve it manually.",
    ],
  },
  {
    title: "Uptime calculation",
    body: [
      "Uptime = successful checks ÷ all recorded checks in the period. Scheduled checks, retries and manual checks all count.",
      "Time without checks (before the monitor existed, or while paused) is not counted, so pausing neither improves nor hurts uptime. Degraded checks count as up.",
    ],
  },
  {
    title: "Response change detection",
    body: [
      "When enabled, the first successful response becomes the baseline. Each later response is normalised and fingerprinted (SHA-256); the full body is never stored.",
      "For JSON, keys are sorted and ignored fields removed. Use 'Compare only these JSON paths' (e.g. version, data.items[0].price) to watch specific values, or 'Ignore fields' for timestamps and request IDs.",
      "A difference opens a 'Response changed' incident. Use Reset baseline after an intended change.",
    ],
  },
  {
    title: "Security model",
    body: [
      "Monitored URLs cannot target localhost, private networks, link-local or cloud metadata addresses. DNS is resolved by APIWatch, every address is validated, and the connection is pinned to the validated address. Each redirect hop is validated again.",
      "To monitor internal services deliberately, set ALLOWED_PRIVATE_CIDRS (e.g. 10.0.0.0/8) — see the configuration docs. Metadata endpoints stay blocked.",
      "Credentials, tokens and webhook URLs are encrypted at rest and never returned to the browser after saving.",
    ],
  },
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Documentation"
        description={
          <>
            A quick reference for how APIWatch behaves. The full guides are in the <code className="font-mono">docs/</code> folder of the repository, and the REST API is documented at{" "}
            <a className="text-brand hover:underline" href="/api/docs" target="_blank" rel="noreferrer">/api/docs</a>.
          </>
        }
      />
      <div className="space-y-4">
        {sections.map((s) => (
          <Card key={s.title}>
            <CardHeader><CardTitle>{s.title}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              {s.body.map((p) => <p key={p}>{p}</p>)}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

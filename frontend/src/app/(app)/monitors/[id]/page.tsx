"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Pause, Pencil, Play, RefreshCw, RotateCcw, ShieldCheck, ShieldAlert } from "lucide-react";
import { api, qs } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Check, Incident, Monitor, Page, Period, SeriesPoint, UptimeStats } from "@/lib/types";
import {
  ERROR_CATEGORY_LABEL,
  INCIDENT_TYPE_LABEL,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatMs,
  formatPct,
  intervalLabel,
  timeAgo,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, EmptyState, Pagination, Segmented, Skeleton, Stat, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { HttpCode, IncidentStatusBadge, MethodBadge, StatusBadge } from "@/components/status";
import { ResponseTimeChart, UptimeChart } from "@/components/charts";
import { MonitorActions, runManualCheck } from "@/components/monitor-actions";

const PERIODS: { value: Period; label: string }[] = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export default function MonitorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>("24h");
  const [checksPage, setChecksPage] = useState(1);
  const [checking, setChecking] = useState(false);

  const monitor = useApi<Monitor>(`/monitors/${id}`, { refreshInterval: 15_000 });
  const uptime = useApi<UptimeStats[]>(`/monitors/${id}/uptime`, { refreshInterval: 30_000 });
  const series = useApi<SeriesPoint[]>(`/monitors/${id}/response-times?period=${period}`, { refreshInterval: 30_000 });
  const checks = useApi<Page<Check>>(`/monitors/${id}/checks${qs({ page: checksPage, page_size: 20 })}`, { refreshInterval: 15_000 });
  const incidents = useApi<Page<Incident>>(`/incidents${qs({ monitor_id: id, page_size: 10 })}`, { refreshInterval: 30_000 });

  const reloadAll = () => {
    void monitor.reload();
    void uptime.reload();
    void series.reload();
    void checks.reload();
    void incidents.reload();
  };

  if (monitor.error?.status === 404) {
    return <EmptyState title="Monitor not found" description="It may have been deleted." action={<Button asChild variant="outline"><Link href="/monitors">Back to monitors</Link></Button>} />;
  }
  const m = monitor.data;
  if (!m) return <Skeleton className="h-96" />;
  const stats = uptime.data?.find((u) => u.period === period);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/monitors" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" /> Monitors
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight">{m.name}</h1>
              <StatusBadge status={m.status} />
            </div>
            <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <MethodBadge method={m.method} />
              <span className="truncate font-mono text-xs">{m.url}</span>
            </p>
            {m.tags.length ? (
              <div className="flex flex-wrap gap-1">
                {m.tags.map((t) => (
                  <Badge key={t} variant="muted">{t}</Badge>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={checking}
              onClick={async () => {
                setChecking(true);
                await runManualCheck(m);
                setChecking(false);
                reloadAll();
              }}
            >
              <RefreshCw className={checking ? "animate-spin" : ""} /> Check now
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await api(`/monitors/${m.id}/${m.enabled ? "pause" : "resume"}`, { method: "POST" });
                toast.success(m.enabled ? "Monitor paused" : "Monitor resumed");
                reloadAll();
              }}
            >
              {m.enabled ? <Pause /> : <Play />} {m.enabled ? "Pause" : "Resume"}
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/monitors/${m.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
            <MonitorActions monitor={m} showView={false} onChanged={reloadAll} onDeleted={() => router.push("/monitors")} />
          </div>
        </div>
      </div>

      {m.last_error && m.status !== "up" ? (
        <div role="status" className="rounded-lg border border-down/30 bg-down/5 px-4 py-3 text-sm">
          <span className="font-medium text-down">{ERROR_CATEGORY_LABEL[m.last_error_category ?? ""] ?? "Last check failed"}: </span>
          {m.last_error}
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Last response" value={formatMs(m.last_response_time_ms)} hint={m.last_checked_at ? timeAgo(m.last_checked_at) : "Not checked yet"} />
        <Stat label="Last HTTP status" value={m.last_status_code ?? "—"} />
        <Stat label="Uptime (24h)" value={formatPct(uptime.data?.[0]?.uptime_percentage)} />
        <Stat label="Interval" value={intervalLabel(m.interval_seconds)} hint={m.next_check_at && m.enabled ? `Next check ${timeAgo(m.next_check_at)}` : "Not scheduled"} />
        <Stat label="Timeout" value={`${m.timeout_seconds}s`} hint={`${m.retries} ${m.retries === 1 ? "retry" : "retries"} before alerting`} />
      </section>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Performance</CardTitle>
            <CardDescription>
              {stats
                ? `${formatPct(stats.uptime_percentage)} uptime · avg ${formatMs(stats.avg_response_time_ms)} · min ${formatMs(stats.min_response_time_ms)} · max ${formatMs(stats.max_response_time_ms)} · ${stats.total_checks} checks (${stats.failed_checks} failed)`
                : "Loading…"}
            </CardDescription>
          </div>
          <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} />
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Response time</p>
            <ResponseTimeChart data={series.data ?? []} long={period !== "24h"} />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Uptime</p>
            <UptimeChart data={series.data ?? []} long={period !== "24h"} height={220} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Check history</CardTitle>
          </CardHeader>
          {checks.data && checks.data.items.length ? (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>Time</TH>
                    <TH>Result</TH>
                    <TH className="text-right">HTTP</TH>
                    <TH className="text-right">Response</TH>
                    <TH className="hidden text-right sm:table-cell">Size</TH>
                    <TH className="hidden md:table-cell">Details</TH>
                  </TR>
                </THead>
                <TBody>
                  {checks.data.items.map((c) => (
                    <TR key={c.id}>
                      <TD className="whitespace-nowrap text-xs text-muted-foreground" title={c.checked_at}>
                        {formatDateTime(c.checked_at)}
                        {c.is_manual ? <span className="ml-1">(manual)</span> : null}
                      </TD>
                      <TD>
                        <span className={`whitespace-nowrap text-xs font-medium ${c.success ? "text-up" : "text-down"}`}>
                          {c.success ? (c.content_changed ? "OK · changed" : "OK") : ERROR_CATEGORY_LABEL[c.error_category ?? ""] ?? "Failed"}
                        </span>
                      </TD>
                      <TD className="text-right"><HttpCode code={c.status_code} /></TD>
                      <TD className="tabular whitespace-nowrap text-right">{formatMs(c.response_time_ms)}</TD>
                      <TD className="tabular hidden whitespace-nowrap text-right text-muted-foreground sm:table-cell">{formatBytes(c.response_size)}</TD>
                      <TD className="hidden max-w-[16rem] truncate text-xs text-muted-foreground md:table-cell" title={c.error_message ?? c.assertion_message ?? ""}>
                        {c.error_message ?? c.assertion_message ?? ""}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <Pagination page={checksPage} pageSize={20} total={checks.data.total} onPage={setChecksPage} />
            </>
          ) : (
            <EmptyState title="No checks yet" description={m.enabled ? "The worker will run the first check shortly, or use Check now." : "This monitor is paused."} className="py-8" />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Configuration</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <Row label="Expected status">{m.expected_status_codes}</Row>
                <Row label="Keyword">
                  {m.keyword ? `${m.keyword_mode === "contains" ? "Contains" : "Does not contain"} "${m.keyword}"` : "—"}
                </Row>
                <Row label="Slow threshold">{m.degraded_threshold_ms ? `${m.degraded_threshold_ms} ms` : "—"}</Row>
                <Row label="Headers">{m.headers.length ? m.headers.map((h) => h.name).join(", ") : "—"}</Row>
                <Row label="Authentication">{m.auth_type === "none" ? "None" : m.auth_type === "basic" ? `Basic (${m.auth_username})` : "Bearer token"}</Row>
                <Row label="Redirects">{m.follow_redirects ? "Followed" : "Not followed"}</Row>
                <Row label="TLS verification">{m.verify_tls ? "Enabled" : "Disabled"}</Row>
                <Row label="Created">{formatDateTime(m.created_at)}</Row>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Response change detection</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {m.change_detection_enabled ? (
                <>
                  <p className={m.content_changed ? "text-degraded" : "text-muted-foreground"}>
                    {m.content_changed
                      ? "The latest response differs from the baseline."
                      : m.baseline_created_at
                        ? `Matches the baseline captured ${timeAgo(m.baseline_created_at)}.`
                        : "The next successful check becomes the baseline."}
                  </p>
                  {m.change_json_paths.length ? <p className="text-xs text-muted-foreground">Comparing: {m.change_json_paths.join(", ")}</p> : null}
                  {m.change_ignore_fields.length ? <p className="text-xs text-muted-foreground">Ignoring: {m.change_ignore_fields.join(", ")}</p> : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await api(`/monitors/${m.id}/baseline/reset`, { method: "POST" });
                      toast.success("Baseline reset. The next check sets a new baseline.");
                      reloadAll();
                    }}
                  >
                    <RotateCcw /> Reset baseline
                  </Button>
                </>
              ) : (
                <p className="text-muted-foreground">Disabled. Enable it in the monitor settings.</p>
              )}
            </CardContent>
          </Card>

          {m.url.startsWith("https://") ? (
            <Card>
              <CardHeader>
                <CardTitle>SSL certificate</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {!m.ssl_check_enabled ? (
                  <p className="text-muted-foreground">Certificate monitoring is disabled.</p>
                ) : !m.ssl ? (
                  <p className="text-muted-foreground">Not checked yet.</p>
                ) : (
                  <div className="space-y-2">
                    <p className={`flex items-center gap-2 font-medium ${m.ssl.valid ? "text-up" : "text-down"}`}>
                      {m.ssl.valid ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                      {m.ssl.valid ? "Valid certificate" : "Certificate problem"}
                    </p>
                    {m.ssl.error ? <p className="text-xs text-down">{m.ssl.error}</p> : null}
                    <dl className="divide-y">
                      <Row label="Expires">
                        {formatDateTime(m.ssl.expires_at)}
                        {m.ssl.days_remaining !== null ? (
                          <span className={m.ssl.days_remaining < 14 ? " text-degraded" : " text-muted-foreground"}> ({m.ssl.days_remaining} days)</span>
                        ) : null}
                      </Row>
                      <Row label="Issuer"><span className="text-xs">{m.ssl.issuer ?? "—"}</span></Row>
                      <Row label="Checked">{timeAgo(m.ssl.checked_at)}</Row>
                    </dl>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Incidents</CardTitle>
        </CardHeader>
        {incidents.data?.items.length ? (
          <ul className="divide-y border-t">
            {incidents.data.items.map((i) => (
              <li key={i.id}>
                <Link href={`/incidents/${i.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-accent/50">
                  <span className="min-w-0">
                    <span className="block font-medium">{INCIDENT_TYPE_LABEL[i.type] ?? i.type}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(i.started_at)} · {formatDuration(i.duration_seconds)} · {i.failure_count} failed checks
                    </span>
                  </span>
                  <IncidentStatusBadge status={i.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No incidents recorded for this monitor.</p>
        )}
      </Card>
    </div>
  );
}

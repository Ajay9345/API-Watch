"use client";

import Link from "next/link";
import { Activity, AlertTriangle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Skeleton, Stat } from "@/components/ui/misc";
import { ResponseTimeChart, UptimeChart } from "@/components/charts";
import { HttpCode, IncidentStatusBadge } from "@/components/status";
import { MonitorTable } from "@/components/monitor-table";
import { WorkerStatus } from "@/components/worker-status";
import { useApi } from "@/lib/use-api";
import { formatMs, formatPct, INCIDENT_TYPE_LABEL, timeAgo, formatDuration, ERROR_CATEGORY_LABEL } from "@/lib/format";
import type { Monitor, Overview, Page } from "@/lib/types";

export default function OverviewPage() {
  const overview = useApi<Overview>("/overview", { refreshInterval: 15_000 });
  const monitors = useApi<Page<Monitor>>("/monitors?page_size=100&sort=status&order=asc", { refreshInterval: 15_000 });
  const o = overview.data;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Live health of every monitored endpoint. Refreshes every 15 seconds."
        actions={
          <>
            <WorkerStatus heartbeat={o?.worker_heartbeat_at ?? null} />
            <Button asChild>
              <Link href="/monitors/new">
                <Plus /> Add monitor
              </Link>
            </Button>
          </>
        }
      />

      {!o ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[92px]" />
          ))}
        </div>
      ) : o.monitors.total === 0 ? (
        <Card>
          <EmptyState
            icon={<Activity />}
            title="No monitors yet"
            description="Add the first API endpoint you want APIWatch to check. The worker starts checking it within seconds."
            action={
              <Button asChild>
                <Link href="/monitors/new">
                  <Plus /> Add monitor
                </Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Summary">
            <Stat label="Total monitors" value={o.monitors.total} hint={`${o.monitors.paused} paused · ${o.monitors.pending} pending`} />
            <Stat label="Operational" value={o.monitors.up} tone="up" />
            <Stat label="Degraded" value={o.monitors.degraded} tone={o.monitors.degraded ? "degraded" : undefined} />
            <Stat label="Down" value={o.monitors.down} tone={o.monitors.down ? "down" : undefined} />
            <Stat
              label="Uptime (24h)"
              value={formatPct(o.uptime_24h.uptime_percentage)}
              hint={`${o.uptime_24h.total_checks.toLocaleString()} checks · 7d ${formatPct(o.uptime_7d.uptime_percentage)}`}
            />
            <Stat label="Avg response (24h)" value={formatMs(o.uptime_24h.avg_response_time_ms)} />
            <Stat
              label="Active incidents"
              value={o.active_incidents}
              tone={o.active_incidents ? "down" : undefined}
              hint={<Link className="hover:underline" href="/incidents?status=active">View incidents</Link>}
            />
            <Stat label="Failed checks (24h)" value={o.uptime_24h.failed_checks.toLocaleString()} />
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Response time</CardTitle>
                <CardDescription>Average of successful checks across all monitors, last 24 hours</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponseTimeChart data={o.response_times_24h} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Daily uptime</CardTitle>
                <CardDescription>All monitors, last 7 days</CardDescription>
              </CardHeader>
              <CardContent>
                <UptimeChart data={o.uptime_series_7d} height={220} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Monitors</CardTitle>
              <Link href="/monitors" className="text-xs text-muted-foreground hover:text-foreground">
                Manage all →
              </Link>
            </CardHeader>
            <MonitorTable monitors={monitors.data?.items ?? []} onChanged={() => { void monitors.reload(); void overview.reload(); }} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Active incidents</CardTitle>
              </CardHeader>
              {o.incidents.length === 0 ? (
                <EmptyState icon={<AlertTriangle />} title="No active incidents" description="Everything that is monitored is responding as expected." className="py-8" />
              ) : (
                <ul className="divide-y border-t">
                  {o.incidents.map((i) => (
                    <li key={i.id}>
                      <Link href={`/incidents/${i.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-accent/50">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{i.monitor_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {INCIDENT_TYPE_LABEL[i.type] ?? i.type} · {formatDuration(i.duration_seconds)} · {i.failure_count} failed checks
                          </p>
                        </div>
                        <IncidentStatusBadge status={i.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Recent activity</CardTitle>
              </CardHeader>
              {o.recent_checks.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-muted-foreground">No checks recorded yet.</p>
              ) : (
                <ul className="divide-y border-t text-sm">
                  {o.recent_checks.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2">
                      <Link href={`/monitors/${c.monitor_id}`} className="flex min-w-0 items-center gap-2 hover:underline">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${c.success ? "bg-up" : "bg-down"}`} />
                        <span className="truncate">{c.monitor_name}</span>
                        {c.is_manual ? <span className="text-xs text-muted-foreground">(manual)</span> : null}
                      </Link>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                        {!c.success && c.error_category && c.error_category !== "http_status" ? (
                          <span className="text-down">{ERROR_CATEGORY_LABEL[c.error_category]}</span>
                        ) : (
                          <HttpCode code={c.status_code} />
                        )}
                        <span className="tabular w-14 text-right">{formatMs(c.response_time_ms)}</span>
                        <span className="w-14 text-right">{timeAgo(c.checked_at)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

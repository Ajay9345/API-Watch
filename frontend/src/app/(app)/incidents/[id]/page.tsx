"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check as CheckIcon, CircleCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Check, Incident, NotificationEvent } from "@/lib/types";
import { ERROR_CATEGORY_LABEL, EVENT_LABEL, INCIDENT_TYPE_LABEL, formatDateTime, formatDuration, formatMs } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton, Stat, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { HttpCode, IncidentStatusBadge } from "@/components/status";

interface Detail {
  incident: Incident;
  checks: Check[];
  notifications: NotificationEvent[];
}

export default function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Detail>(`/incidents/${id}`, { refreshInterval: 15_000 });
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!data) return <Skeleton className="h-96" />;
  const i = data.incident;

  const act = async (action: "acknowledge" | "resolve") => {
    try {
      await api(`/incidents/${i.id}/${action}`, { method: "POST" });
      toast.success(action === "acknowledge" ? "Incident acknowledged" : "Incident resolved");
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const timeline = [
    { at: i.started_at, label: "Incident opened", detail: i.error_message },
    ...(i.acknowledged_at ? [{ at: i.acknowledged_at, label: "Acknowledged", detail: null }] : []),
    ...(i.resolved_at
      ? [{ at: i.resolved_at, label: i.resolution === "automatic" ? "Recovered automatically" : i.resolution === "baseline_reset" ? "Resolved by resetting the baseline" : "Resolved manually", detail: null }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/incidents" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" /> Incidents
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{INCIDENT_TYPE_LABEL[i.type] ?? i.type}</h1>
              <IncidentStatusBadge status={i.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              <Link href={`/monitors/${i.monitor_id}`} className="font-medium text-foreground hover:underline">{i.monitor_name}</Link>{" "}
              <span className="font-mono text-xs">{i.monitor_url}</span>
            </p>
          </div>
          <div className="flex gap-2">
            {i.status === "open" ? (
              <Button variant="outline" onClick={() => act("acknowledge")}><CheckIcon /> Acknowledge</Button>
            ) : null}
            {i.status !== "resolved" ? (
              <Button variant="outline" onClick={() => act("resolve")}><CircleCheck /> Resolve</Button>
            ) : null}
          </div>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Started" value={<span className="text-base">{formatDateTime(i.started_at)}</span>} />
        <Stat label="Duration" value={formatDuration(i.duration_seconds)} hint={i.resolved_at ? "Resolved" : "Ongoing"} />
        <Stat label="Failed checks" value={i.failure_count} />
        <Stat label="Last failure" value={<span className="text-base">{formatDateTime(i.last_failure_at)}</span>} hint={i.last_status_code ? `HTTP ${i.last_status_code}` : (ERROR_CATEGORY_LABEL[i.error_category ?? ""] ?? undefined)} />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Timeline</CardTitle></CardHeader>
          <CardContent>
            <ol className="relative space-y-4 border-l pl-4">
              {timeline.map((t) => (
                <li key={t.label} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-muted-foreground" />
                  <p className="font-medium">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(t.at)}</p>
                  {t.detail ? <p className="mt-1 break-words text-xs">{t.detail}</p> : null}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Checks during this incident</CardTitle></CardHeader>
          <Table>
            <THead>
              <TR><TH>Time</TH><TH>Result</TH><TH className="text-right">HTTP</TH><TH className="text-right">Response</TH></TR>
            </THead>
            <TBody>
              {data.checks.map((c) => (
                <TR key={c.id}>
                  <TD className="text-xs text-muted-foreground">{formatDateTime(c.checked_at)}</TD>
                  <TD className={`text-xs font-medium ${c.success ? "text-up" : "text-down"}`}>
                    {c.success ? "OK" : (ERROR_CATEGORY_LABEL[c.error_category ?? ""] ?? "Failed")}
                  </TD>
                  <TD className="text-right"><HttpCode code={c.status_code} /></TD>
                  <TD className="tabular text-right">{formatMs(c.response_time_ms)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {data.checks.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No checks in this window (history may have been cleaned up by retention).</p> : null}
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Notifications</CardTitle></CardHeader>
        {data.notifications.length ? (
          <ul className="divide-y border-t text-sm">
            {data.notifications.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <span>{EVENT_LABEL[n.event_type]} → {n.channel_name ?? "deleted channel"}</span>
                <span className={`text-xs ${n.status === "sent" ? "text-up" : n.status === "failed" ? "text-down" : "text-muted-foreground"}`}>
                  {n.status}{n.last_error ? ` · ${n.last_error}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No notifications were sent for this incident.</p>
        )}
      </Card>
    </div>
  );
}

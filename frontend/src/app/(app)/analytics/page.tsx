"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApi } from "@/lib/use-api";
import type { Analytics, Period } from "@/lib/types";
import { ERROR_CATEGORY_LABEL, formatMs, formatPct } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Segmented, Skeleton, Stat, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { ResponseTimeChart, UptimeChart } from "@/components/charts";
import { StatusDot } from "@/components/status";

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>("7d");
  const { data } = useApi<Analytics>(`/analytics?period=${period}`, { refreshInterval: 60_000 });
  const long = period !== "24h";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Computed from stored check results. Uptime is successful checks ÷ recorded checks; paused time is not counted."
        actions={
          <Segmented
            label="Period"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "24h", label: "24 hours" },
              { value: "7d", label: "7 days" },
              { value: "30d", label: "30 days" },
              { value: "90d", label: "90 days" },
            ]}
          />
        }
      />
      {!data ? (
        <Skeleton className="h-96" />
      ) : data.summary.total_checks === 0 ? (
        <Card>
          <EmptyState icon={<BarChart3 />} title="No checks in this period" description="Analytics appear once monitors have been checked." />
        </Card>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Uptime" value={formatPct(data.summary.uptime_percentage, 3)} />
            <Stat label="Avg response" value={formatMs(data.summary.avg_response_time_ms)} />
            <Stat label="Min / max" value={<span className="text-lg">{formatMs(data.summary.min_response_time_ms)} / {formatMs(data.summary.max_response_time_ms)}</span>} />
            <Stat label="Checks" value={data.summary.total_checks.toLocaleString()} hint={`${data.summary.successful_checks.toLocaleString()} successful`} />
            <Stat label="Failures" value={data.summary.failed_checks.toLocaleString()} tone={data.summary.failed_checks ? "down" : undefined} hint={`${data.incidents} incidents opened`} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Uptime trend</CardTitle>
              </CardHeader>
              <CardContent>
                <UptimeChart data={data.series} long={long} height={240} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Response-time trend</CardTitle>
                <CardDescription>Average of successful checks</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponseTimeChart data={data.series} long={long} height={240} />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Failure distribution</CardTitle>
              </CardHeader>
              <CardContent>
                {data.failures.length ? (
                  <div style={{ height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.failures.map((f) => ({ ...f, label: ERROR_CATEGORY_LABEL[f.category] ?? f.category }))} layout="vertical" margin={{ left: 8, right: 16 }}>
                        <CartesianGrid horizontal={false} stroke="var(--border)" />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                        <Tooltip cursor={{ fill: "var(--accent)" }} contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }} />
                        <Bar dataKey="count" fill="var(--down)" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No failed checks in this period.</p>
                )}
              </CardContent>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Endpoint comparison</CardTitle>
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>Monitor</TH>
                    <TH className="text-right">Uptime</TH>
                    <TH className="text-right">Avg</TH>
                    <TH className="hidden text-right sm:table-cell">p95</TH>
                    <TH className="hidden text-right md:table-cell">Max</TH>
                    <TH className="text-right">Failures</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.monitors.map((m) => (
                    <TR key={m.monitor_id}>
                      <TD>
                        <Link href={`/monitors/${m.monitor_id}`} className="flex items-center gap-2 hover:underline">
                          <StatusDot status={m.status} />
                          <span className="truncate">{m.name}</span>
                        </Link>
                      </TD>
                      <TD className="tabular text-right">{formatPct(m.uptime_percentage)}</TD>
                      <TD className="tabular text-right">{formatMs(m.avg_response_time_ms)}</TD>
                      <TD className="tabular hidden text-right sm:table-cell">{formatMs(m.p95_response_time_ms)}</TD>
                      <TD className="tabular hidden text-right md:table-cell">{formatMs(m.max_response_time_ms)}</TD>
                      <TD className={`tabular text-right ${m.failed_checks ? "text-down" : ""}`}>{m.failed_checks}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

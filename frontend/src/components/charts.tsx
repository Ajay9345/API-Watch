"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SeriesPoint } from "@/lib/types";
import { formatMs, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";

function tick(ts: string, long: boolean) {
  const d = new Date(ts);
  return long
    ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

const axis = { fontSize: 11, fill: "var(--muted-foreground)" };

function ChartTooltip({
  active,
  payload,
  long,
}: {
  active?: boolean;
  payload?: { payload: SeriesPoint }[];
  long: boolean;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">
        {new Date(p.timestamp).toLocaleString(undefined, long ? { dateStyle: "medium" } : { dateStyle: "short", timeStyle: "short" })}
      </p>
      <p className="tabular">Avg {formatMs(p.avg_ms)}{p.min_ms !== null ? ` · min ${formatMs(p.min_ms)} · max ${formatMs(p.max_ms)}` : ""}</p>
      <p className="tabular text-muted-foreground">
        {p.checks} checks · {p.failures} failed · {formatPct(p.uptime_percentage)} up
      </p>
    </div>
  );
}

export function ResponseTimeChart({ data, long = false, height = 220 }: { data: SeriesPoint[]; long?: boolean; height?: number }) {
  if (!data.length) return <ChartEmpty height={height} />;
  return (
    <div style={{ height }} role="img" aria-label="Response time chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id="rt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="timestamp" tickFormatter={(t) => tick(t, long)} tick={axis} tickLine={false} axisLine={false} minTickGap={40} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}`} unit=" ms" width={64} />
          <Tooltip content={<ChartTooltip long={long} />} />
          <Area
            type="monotone"
            dataKey="avg_ms"
            stroke="var(--brand)"
            strokeWidth={1.75}
            fill="url(#rt)"
            connectNulls
            isAnimationActive={false}
            // A lone data point has no line segment to draw; show points while the series is sparse.
            dot={data.filter((d) => d.avg_ms != null).length < 3 ? { r: 3, fill: "var(--brand)", strokeWidth: 0 } : false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function barColor(p: SeriesPoint) {
  if (p.uptime_percentage === null) return "var(--muted)";
  if (p.uptime_percentage >= 99.5) return "var(--up)";
  if (p.uptime_percentage >= 95) return "var(--degraded)";
  return "var(--down)";
}

export function UptimeChart({ data, long = true, height = 180 }: { data: SeriesPoint[]; long?: boolean; height?: number }) {
  if (!data.length) return <ChartEmpty height={height} />;
  return (
    <div style={{ height }} role="img" aria-label="Uptime chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="timestamp" tickFormatter={(t) => tick(t, long)} tick={axis} tickLine={false} axisLine={false} minTickGap={30} />
          <YAxis domain={[0, 100]} tick={axis} tickLine={false} axisLine={false} unit="%" width={48} />
          <Tooltip content={<ChartTooltip long={long} />} cursor={{ fill: "var(--accent)" }} />
          <Bar dataKey="uptime_percentage" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((p) => (
              <Cell key={p.timestamp} fill={barColor(p)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Compact status strip: one bar per bucket, coloured by uptime. */
export function UptimeStrip({ data, className }: { data: SeriesPoint[]; className?: string }) {
  if (!data.length) return <p className="text-xs text-muted-foreground">No checks recorded yet.</p>;
  return (
    <div className={cn("flex h-8 items-end gap-[2px]", className)} aria-label="Uptime history">
      {data.map((p) => (
        <div
          key={p.timestamp}
          className="h-full flex-1 rounded-[2px]"
          style={{ background: barColor(p), minWidth: 2 }}
          title={`${new Date(p.timestamp).toLocaleString()} — ${formatPct(p.uptime_percentage)} (${p.checks} checks)`}
        />
      ))}
    </div>
  );
}

function ChartEmpty({ height }: { height: number }) {
  return (
    <div
      style={{ height }}
      className="flex items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground"
    >
      No data for this period yet
    </div>
  );
}

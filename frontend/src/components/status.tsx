import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "@/lib/format";
import type { IncidentStatus, MonitorStatus } from "@/lib/types";

const DOT: Record<MonitorStatus, string> = {
  up: "bg-up",
  down: "bg-down",
  degraded: "bg-degraded",
  paused: "bg-paused",
  pending: "bg-pending",
};

const TEXT: Record<MonitorStatus, string> = {
  up: "text-up",
  down: "text-down",
  degraded: "text-degraded",
  paused: "text-muted-foreground",
  pending: "text-pending",
};

export function StatusDot({ status, className }: { status: MonitorStatus; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2 w-2 shrink-0", className)}>
      {status === "down" ? (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-down opacity-60 motion-reduce:hidden" />
      ) : null}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", DOT[status])} />
    </span>
  );
}

export function StatusBadge({ status }: { status: MonitorStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium uppercase tracking-wide",
        TEXT[status],
      )}
      data-status={status}
    >
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}

const INCIDENT_STYLE: Record<IncidentStatus, string> = {
  open: "border-down/40 bg-down/10 text-down",
  acknowledged: "border-degraded/40 bg-degraded/10 text-degraded",
  resolved: "border-up/40 bg-up/10 text-up",
};

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium uppercase tracking-wide",
        INCIDENT_STYLE[status],
      )}
    >
      {status}
    </span>
  );
}

export function MethodBadge({ method }: { method: string }) {
  return (
    <span className="inline-flex rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
      {method}
    </span>
  );
}

export function HttpCode({ code }: { code: number | null }) {
  if (code === null) return <span className="text-muted-foreground">—</span>;
  const tone = code < 300 ? "text-up" : code < 400 ? "text-pending" : code < 500 ? "text-degraded" : "text-down";
  return <span className={cn("tabular font-mono text-xs font-medium", tone)}>{code}</span>;
}

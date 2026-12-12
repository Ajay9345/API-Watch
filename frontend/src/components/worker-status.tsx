"use client";

import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Shows whether the monitoring worker has reported in recently (heartbeat every ~30s). */
export function WorkerStatus({ heartbeat }: { heartbeat: string | null }) {
  const age = heartbeat ? (Date.now() - new Date(heartbeat).getTime()) / 1000 : Infinity;
  const healthy = age < 120;
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs",
        healthy ? "text-muted-foreground" : "border-degraded/50 text-degraded",
      )}
      title={heartbeat ? `Last heartbeat ${new Date(heartbeat).toLocaleString()}` : "No heartbeat received"}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", healthy ? "bg-up" : "bg-degraded")} />
      {heartbeat ? (healthy ? "Worker running" : `Worker last seen ${timeAgo(heartbeat)}`) : "Worker not running"}
    </span>
  );
}

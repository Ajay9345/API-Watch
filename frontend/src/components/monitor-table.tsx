"use client";

import Link from "next/link";
import type { Monitor } from "@/lib/types";
import { formatMs, formatPct, timeAgo } from "@/lib/format";
import { HttpCode, MethodBadge, StatusBadge } from "./status";
import { MonitorActions } from "./monitor-actions";
import { Table, TBody, TD, TH, THead, TR } from "./ui/misc";

export function MonitorTable({ monitors, onChanged }: { monitors: Monitor[]; onChanged: () => void }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>Monitor</TH>
          <TH className="hidden md:table-cell">Method</TH>
          <TH>Status</TH>
          <TH className="text-right">Response</TH>
          <TH className="hidden text-right sm:table-cell">HTTP</TH>
          <TH className="hidden text-right md:table-cell">Uptime 24h</TH>
          <TH className="hidden lg:table-cell">Last checked</TH>
          <TH className="w-10">
            <span className="sr-only">Actions</span>
          </TH>
        </TR>
      </THead>
      <TBody>
        {monitors.map((m) => (
          <TR key={m.id} className="hover:bg-accent/40" data-testid={`monitor-row-${m.id}`}>
            <TD className="max-w-[18rem]">
              <Link href={`/monitors/${m.id}`} className="block min-w-0">
                <span className="block truncate font-medium hover:underline">{m.name}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">{m.url}</span>
              </Link>
            </TD>
            <TD className="hidden md:table-cell">
              <MethodBadge method={m.method} />
            </TD>
            <TD>
              <StatusBadge status={m.status} />
            </TD>
            <TD className="tabular text-right">{formatMs(m.last_response_time_ms)}</TD>
            <TD className="hidden text-right sm:table-cell">
              <HttpCode code={m.last_status_code} />
            </TD>
            <TD className="tabular hidden text-right md:table-cell">{formatPct(m.uptime_24h)}</TD>
            <TD className="hidden text-muted-foreground lg:table-cell" title={m.last_checked_at ?? undefined}>
              {timeAgo(m.last_checked_at)}
            </TD>
            <TD>
              <MonitorActions monitor={m} onChanged={onChanged} />
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
